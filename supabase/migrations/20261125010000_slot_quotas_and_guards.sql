-- Per-slot quotas, and protecting orders that are already booked:
--   * a slot's limit (default or per-slot) can't drop below the orders already booked
--     for that slot when it is still upcoming today
--   * an order option can't be switched off while unfinished orders use it
--   * hours / slot length can't change so that an unfinished order's time falls off the schedule

-- ---------------------------------------------------------------------------
-- Per-slot quota overrides (repeat daily). quota = 0 closes that slot.
-- ---------------------------------------------------------------------------
create table public.slot_quotas (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  slot_time time not null,
  quota integer not null check (quota between 0 and 500),
  primary key (tenant_id, slot_time)
);

alter table public.slot_quotas enable row level security;

create policy "slot quotas follow the shop" on public.slot_quotas
  for select using (
    exists (
      select 1 from public.tenants t
      where t.id = tenant_id
        and ((t.is_active and t.is_approved) or t.owner_id = auth.uid() or public.is_admin())
    )
  );
create policy "owner manages slot quotas" on public.slot_quotas
  for all using (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()));

-- The limit that applies to a slot time: its override, else the shop default.
create function public.slot_quota_at(p_tenant_id uuid, p_slot time)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(
    (select quota from public.slot_quotas where tenant_id = p_tenant_id and slot_time = p_slot),
    (select slot_quota from public.tenants where id = p_tenant_id)
  );
$$;

-- Orders (not cancelled) booked for a slot time today, if that slot is still upcoming.
-- Past slots return 0: lowering their limit no longer affects anyone.
create function public.upcoming_booked(p_tenant_id uuid, p_slot time)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select count(*)::integer
  from public.orders o
  where o.tenant_id = p_tenant_id
    and o.status <> 'cancelled'
    and o.slot_at >= now()
    and (o.slot_at at time zone 'Asia/Jakarta')::date = (now() at time zone 'Asia/Jakarta')::date
    and (o.slot_at at time zone 'Asia/Jakarta')::time = p_slot;
$$;

-- Raised messages start with a code the app translates (see src/lib/slot-rules.ts).
create function public.check_slot_quota_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_tenant uuid := coalesce(new.tenant_id, old.tenant_id);
  v_slot time := coalesce(new.slot_time, old.slot_time);
  v_new_limit integer;
  v_booked integer;
begin
  if tg_op = 'DELETE' then
    v_new_limit := (select slot_quota from public.tenants where id = v_tenant);
  else
    v_new_limit := new.quota;
  end if;
  -- the tenant row is gone when the delete cascades from deleting the shop
  if v_new_limit is null then
    return coalesce(new, old);
  end if;

  v_booked := public.upcoming_booked(v_tenant, v_slot);
  if v_new_limit < v_booked then
    raise exception 'QUOTA_BELOW_BOOKED:% %', to_char(v_slot, 'HH24.MI'), v_booked;
  end if;
  return coalesce(new, old);
end;
$$;

create trigger slot_quotas_guard
  before insert or update or delete on public.slot_quotas
  for each row execute function public.check_slot_quota_change();

-- ---------------------------------------------------------------------------
-- Guard changes to a shop's options, schedule and default quota
-- ---------------------------------------------------------------------------
create function public.check_tenant_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_option public.fulfillment_type;
  v_count integer;
  v_bad record;
begin
  -- options switched off while unfinished orders still use them
  foreach v_option in array array['dine_in', 'pickup', 'delivery']::public.fulfillment_type[] loop
    if (v_option = 'dine_in' and old.offers_dine_in and not new.offers_dine_in)
       or (v_option = 'pickup' and old.offers_pickup and not new.offers_pickup)
       or (v_option = 'delivery' and old.offers_delivery and not new.offers_delivery) then
      select count(*) into v_count
      from public.orders
      where tenant_id = new.id
        and fulfillment = v_option
        and status in ('pending', 'confirmed', 'preparing', 'ready');
      if v_count > 0 then
        raise exception 'OPTION_IN_USE:% %', v_option, v_count;
      end if;
    end if;
  end loop;

  -- schedule changed: every unfinished order must still sit on the new cycle
  if (new.open_time, new.close_time, new.slot_interval_minutes)
     is distinct from (old.open_time, old.close_time, old.slot_interval_minutes) then
    select (o.slot_at at time zone 'Asia/Jakarta')::time as t into v_bad
    from public.orders o
    where o.tenant_id = new.id
      and o.status in ('pending', 'confirmed', 'preparing', 'ready')
      and (
        (o.slot_at at time zone 'Asia/Jakarta')::time < new.open_time
        or (o.slot_at at time zone 'Asia/Jakarta')::time >= new.close_time
        or (extract(epoch from (o.slot_at at time zone 'Asia/Jakarta')::time - new.open_time) / 60)::integer
             % new.slot_interval_minutes <> 0
      )
    limit 1;
    if found then
      raise exception 'SLOT_IN_USE:%', to_char(v_bad.t, 'HH24.MI');
    end if;
  end if;

  -- default quota lowered below an upcoming slot that has no override of its own
  if new.slot_quota < old.slot_quota then
    select (o.slot_at at time zone 'Asia/Jakarta')::time as t, count(*)::integer as n into v_bad
    from public.orders o
    where o.tenant_id = new.id
      and o.status <> 'cancelled'
      and o.slot_at >= now()
      and (o.slot_at at time zone 'Asia/Jakarta')::date = (now() at time zone 'Asia/Jakarta')::date
      and not exists (
        select 1 from public.slot_quotas q
        where q.tenant_id = new.id and q.slot_time = (o.slot_at at time zone 'Asia/Jakarta')::time
      )
    group by 1
    having count(*) > new.slot_quota
    order by 2 desc
    limit 1;
    if found then
      raise exception 'QUOTA_BELOW_BOOKED:% %', to_char(v_bad.t, 'HH24.MI'), v_bad.n;
    end if;
  end if;

  return new;
end;
$$;

create trigger tenants_guard_changes
  before update on public.tenants
  for each row execute function public.check_tenant_change();

-- ---------------------------------------------------------------------------
-- place_order: use the slot's own quota
-- ---------------------------------------------------------------------------
create or replace function public.place_order(
  p_tenant_id uuid,
  p_fulfillment public.fulfillment_type,
  p_slot_at timestamptz,
  p_items jsonb,
  p_delivery_address text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_tenant public.tenants%rowtype;
  v_local timestamp := p_slot_at at time zone 'Asia/Jakarta';
  v_slot_min integer := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;
  v_open_min integer;
  v_close_min integer;
  v_booked integer;
  v_order_id uuid;
  v_subtotal integer := 0;
  v_delivery_fee integer := 0;
  v_item jsonb;
  v_menu public.menu_items%rowtype;
  v_qty integer;
  v_offered boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_tenant
  from public.tenants
  where id = p_tenant_id and is_active and is_approved
  for update;

  if not found then
    raise exception 'Tenant not found';
  end if;

  -- computed separately: PL/pgSQL ends an IF condition at the first THEN, even inside CASE
  v_offered := case p_fulfillment
    when 'dine_in' then v_tenant.offers_dine_in
    when 'pickup' then v_tenant.offers_pickup
    when 'delivery' then v_tenant.offers_delivery
  end;
  if not v_offered then
    raise exception 'This tenant does not offer %', p_fulfillment;
  end if;

  if p_fulfillment = 'delivery' and coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'Delivery address is required';
  end if;

  if v_local::date <> (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Orders can only be scheduled for today';
  end if;
  if p_slot_at < now() + make_interval(mins => v_tenant.lead_time_minutes) then
    raise exception 'This slot is no longer available';
  end if;

  v_open_min := extract(hour from v_tenant.open_time)::integer * 60 + extract(minute from v_tenant.open_time)::integer;
  v_close_min := extract(hour from v_tenant.close_time)::integer * 60 + extract(minute from v_tenant.close_time)::integer;
  if extract(second from v_local) <> 0
     or v_slot_min < v_open_min
     or v_slot_min >= v_close_min
     or (v_slot_min - v_open_min) % v_tenant.slot_interval_minutes <> 0 then
    raise exception 'Invalid time slot';
  end if;

  select count(*) into v_booked
  from public.orders
  where tenant_id = p_tenant_id and slot_at = p_slot_at and status <> 'cancelled';

  if v_booked >= public.slot_quota_at(p_tenant_id, v_local::time) then
    raise exception 'This slot is full';
  end if;

  insert into public.orders (student_id, tenant_id, fulfillment, slot_at, delivery_address, notes)
  values (auth.uid(), p_tenant_id, p_fulfillment, p_slot_at, p_delivery_address, p_notes)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 then
      raise exception 'Invalid quantity';
    end if;

    select * into v_menu
    from public.menu_items
    where id = (v_item ->> 'menu_item_id')::uuid and tenant_id = p_tenant_id and is_available;

    if not found then
      raise exception 'A menu item is no longer available';
    end if;

    insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity)
    values (v_order_id, v_menu.id, v_menu.name, v_menu.price, v_qty);

    v_subtotal := v_subtotal + v_menu.price * v_qty;
  end loop;

  if v_subtotal = 0 then
    raise exception 'Order is empty';
  end if;

  if p_fulfillment = 'delivery' then
    v_delivery_fee := v_tenant.delivery_fee;
  end if;

  update public.orders
  set subtotal = v_subtotal, delivery_fee = v_delivery_fee, total = v_subtotal + v_delivery_fee
  where id = v_order_id;

  return v_order_id;
end;
$$;

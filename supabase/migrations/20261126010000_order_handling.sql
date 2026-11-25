-- Order handling for tenants:
--   * daily order numbers (#1, #2, … per shop per WIB day) for calling out at the counter
--   * "unclaimed" orders (ready, never picked up)
--   * orders the tenant doesn't accept in time are cancelled automatically
--   * weekly closing days (Sunday by default)

-- ---------------------------------------------------------------------------
-- Daily order numbers. The row id stays the real key; order_no restarts every day.
-- ---------------------------------------------------------------------------
alter table public.orders
  add column order_date date,
  add column order_no integer,
  -- why an order was cancelled, when the system did it ('not_accepted')
  add column cancel_reason text;

update public.orders o
set order_date = (o.created_at at time zone 'Asia/Jakarta')::date,
    order_no = n.no
from (
  select id, row_number() over (
    partition by tenant_id, (created_at at time zone 'Asia/Jakarta')::date
    order by created_at
  ) as no
  from public.orders
) n
where n.id = o.id;

alter table public.orders
  alter column order_date set not null,
  alter column order_no set not null;

create unique index orders_daily_number on public.orders (tenant_id, order_date, order_no);

create function public.assign_order_number()
returns trigger
language plpgsql
as $$
begin
  new.order_date := (now() at time zone 'Asia/Jakarta')::date;
  -- serialise numbering per shop per day so two orders never get the same number
  perform pg_advisory_xact_lock(hashtext(new.tenant_id::text || new.order_date::text));
  select coalesce(max(order_no), 0) + 1 into new.order_no
  from public.orders
  where tenant_id = new.tenant_id and order_date = new.order_date;
  return new;
end;
$$;

create trigger orders_assign_number
  before insert on public.orders
  for each row execute function public.assign_order_number();

-- ---------------------------------------------------------------------------
-- Unclaimed: a ready order nobody collected. Only the tenant sets it.
-- ---------------------------------------------------------------------------
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_current public.order_status;
begin
  select o.status into v_current
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  where o.id = p_order_id and t.owner_id = auth.uid()
  for update of o;

  if not found then
    raise exception 'Order not found';
  end if;

  if not (
    (v_current = 'pending' and p_status in ('confirmed', 'cancelled'))
    or (v_current = 'confirmed' and p_status in ('preparing', 'cancelled'))
    or (v_current = 'preparing' and p_status = 'ready')
    or (v_current = 'ready' and p_status in ('completed', 'unclaimed'))
  ) then
    raise exception 'Can''t change an order from % to %', v_current, p_status;
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auto-cancel: a pending order must be accepted by 15 minutes before its slot.
-- Orders placed later than that still get 5 minutes for the tenant to react.
-- ---------------------------------------------------------------------------
create function public.expire_unaccepted_orders()
returns integer
language sql
security definer set search_path = public
as $$
  with expired as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_accepted'
    where status = 'pending'
      and now() >= slot_at - interval '15 minutes'
      and now() >= created_at + interval '5 minutes'
    returning 1
  )
  select count(*)::integer from expired;
$$;

grant execute on function public.expire_unaccepted_orders() to authenticated;

-- Run it every minute where pg_cron is available (Supabase); the app also calls it
-- whenever orders are loaded, so nothing waits on the schedule.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expire-unaccepted-orders', '* * * * *', 'select public.expire_unaccepted_orders()');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Weekly closing days (0 = Sunday … 6 = Saturday), Sunday by default.
-- ---------------------------------------------------------------------------
alter table public.tenants
  add column closed_weekdays smallint[] not null default '{0}',
  add constraint tenants_closed_weekdays_valid check (
    closed_weekdays <@ '{0,1,2,3,4,5,6}'::smallint[] and cardinality(closed_weekdays) < 7
  );

grant update (closed_weekdays) on public.tenants to authenticated;

-- place_order: refuse orders on a closing day
create or replace function public.place_order(
  p_tenant_id uuid,
  p_fulfillment public.fulfillment_type,
  p_slot_at timestamptz,
  p_items jsonb,
  p_delivery_address text default null,
  p_notes text default null,
  p_payment_method public.payment_method default 'cash'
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
  if extract(dow from v_local)::smallint = any (v_tenant.closed_weekdays) then
    raise exception 'This tenant is closed today';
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

  if p_payment_method = 'qris' and v_tenant.qris_image_url is null then
    raise exception 'This tenant does not accept QRIS';
  end if;

  insert into public.orders (student_id, tenant_id, fulfillment, slot_at, delivery_address, notes, payment_method)
  values (auth.uid(), p_tenant_id, p_fulfillment, p_slot_at, p_delivery_address, p_notes, p_payment_method)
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

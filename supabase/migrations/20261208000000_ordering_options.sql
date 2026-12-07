-- Ordering options for shops:
--   * uses_slots: the order cycle can be switched off. With it on (default), students
--     pick one of the cycle's slots, each with a quota, as before. Off, they pick any
--     time during opening hours, with no quota. Either way the time must be at least
--     lead_time_minutes away (the minimum prep time), so orders never arrive suddenly.
--   * free_delivery_min_items: delivery is free from this many portions in one order
--     (null: never free).
-- Cuisine is no longer asked for; the column stays, with its '' default.

alter table public.tenants
  add column uses_slots boolean not null default true,
  add column free_delivery_min_items integer check (free_delivery_min_items between 1 and 100);

grant update (uses_slots, free_delivery_min_items) on public.tenants to authenticated;

-- ---------------------------------------------------------------------------
-- place_order: as in *_po_menu_items.sql, plus the two options above.
-- ---------------------------------------------------------------------------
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
  v_slot_at timestamptz := p_slot_at;
  v_local timestamp;
  v_slot_min integer;
  v_open_min integer;
  v_close_min integer;
  v_booked integer;
  v_sold integer;
  v_order_id uuid;
  v_subtotal integer := 0;
  v_delivery_fee integer := 0;
  v_item jsonb;
  v_menu public.menu_items%rowtype;
  v_qty integer;
  v_offered boolean;
  v_is_po boolean;
  v_pickup date;
  v_portions integer := 0;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  -- locked: orders for one shop are placed one at a time, so quota and stock hold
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

  -- what kind of order: all regular, or all PO for one pickup date
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_menu
    from public.menu_items
    where id = (v_item ->> 'menu_item_id')::uuid and tenant_id = p_tenant_id and is_available;
    if not found then
      raise exception 'A menu item is no longer available';
    end if;
    if v_is_po is null then
      v_is_po := v_menu.menu_type = 'po';
      v_pickup := v_menu.po_pickup_date;
    elsif v_is_po <> (v_menu.menu_type = 'po') then
      raise exception 'Pre-order and regular items must be ordered separately';
    elsif v_is_po and v_menu.po_pickup_date <> v_pickup then
      raise exception 'Pre-order items must share a pickup date';
    end if;
    if v_is_po and now() < v_menu.po_opens_at then
      raise exception 'This pre-order is not open yet';
    end if;
    if v_is_po and now() >= v_menu.po_closes_at then
      raise exception 'This pre-order is closed';
    end if;
  end loop;

  if v_is_po is null then
    raise exception 'Order is empty';
  end if;

  if v_is_po then
    if p_payment_method = 'cash' then
      raise exception 'Pre-orders must be paid online';
    end if;
    v_slot_at := (v_pickup + v_tenant.open_time) at time zone 'Asia/Jakarta';
  else
    if v_slot_at is null then
      raise exception 'Invalid time slot';
    end if;
    v_local := v_slot_at at time zone 'Asia/Jakarta';
    v_slot_min := extract(hour from v_local)::integer * 60 + extract(minute from v_local)::integer;

    if v_local::date <> (now() at time zone 'Asia/Jakarta')::date then
      raise exception 'Orders can only be scheduled for today';
    end if;
    if extract(dow from v_local)::smallint = any (v_tenant.closed_weekdays) then
      raise exception 'This tenant is closed today';
    end if;
    if v_slot_at < now() + make_interval(mins => v_tenant.lead_time_minutes) then
      raise exception 'This slot is no longer available';
    end if;

    v_open_min := extract(hour from v_tenant.open_time)::integer * 60 + extract(minute from v_tenant.open_time)::integer;
    v_close_min := extract(hour from v_tenant.close_time)::integer * 60 + extract(minute from v_tenant.close_time)::integer;
    -- with a cycle the time must be one of its slots; without one any whole minute
    -- during opening hours will do, and there is no per-slot quota
    if extract(second from v_local) <> 0
       or v_slot_min < v_open_min
       or v_slot_min >= v_close_min
       or (v_tenant.uses_slots and (v_slot_min - v_open_min) % v_tenant.slot_interval_minutes <> 0) then
      raise exception 'Invalid time slot';
    end if;

    if v_tenant.uses_slots then
      select count(*) into v_booked
      from public.orders
      where tenant_id = p_tenant_id and slot_at = v_slot_at and status <> 'cancelled' and not is_pre_order;

      if v_booked >= public.slot_quota_at(p_tenant_id, v_local::time) then
        raise exception 'This slot is full';
      end if;
    end if;
  end if;

  if p_payment_method = 'qris' and v_tenant.qris_image_url is null then
    raise exception 'This tenant does not accept QRIS';
  end if;
  if p_payment_method = 'transfer' and v_tenant.bank_account_number is null then
    raise exception 'This tenant does not accept bank transfer';
  end if;

  insert into public.orders (student_id, tenant_id, fulfillment, slot_at, delivery_address, notes, payment_method, is_pre_order)
  values (auth.uid(), p_tenant_id, p_fulfillment, v_slot_at, p_delivery_address, p_notes, p_payment_method, v_is_po)
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 then
      raise exception 'Invalid quantity';
    end if;

    select * into v_menu
    from public.menu_items
    where id = (v_item ->> 'menu_item_id')::uuid and tenant_id = p_tenant_id and is_available;

    -- counted before this order's own rows go in; the message carries what is left
    if v_is_po and v_menu.po_stock is not null then
      v_sold := public.po_item_sold(v_menu.id, v_pickup);
      if v_sold >= v_menu.po_stock then
        raise exception 'Sold out:%', v_menu.name;
      end if;
      if v_sold + v_qty > v_menu.po_stock then
        raise exception 'Not enough stock:%:%', v_menu.po_stock - v_sold, v_menu.name;
      end if;
    end if;

    insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity)
    values (v_order_id, v_menu.id, v_menu.name, v_menu.price, v_qty);

    v_subtotal := v_subtotal + v_menu.price * v_qty;
    v_portions := v_portions + v_qty;
  end loop;

  if v_subtotal = 0 then
    raise exception 'Order is empty';
  end if;

  if p_fulfillment = 'delivery'
     and (v_tenant.free_delivery_min_items is null or v_portions < v_tenant.free_delivery_min_items) then
    v_delivery_fee := v_tenant.delivery_fee;
  end if;

  update public.orders
  set subtotal = v_subtotal, delivery_fee = v_delivery_fee, total = v_subtotal + v_delivery_fee
  where id = v_order_id;

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Turning the cycle on or off counts as a schedule change for unfinished orders.
-- ---------------------------------------------------------------------------
create or replace function public.check_tenant_change()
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

  -- schedule changed: every unfinished order must still sit inside the new hours, and
  -- on the new cycle when the shop uses one
  if (new.open_time, new.close_time, new.slot_interval_minutes, new.uses_slots)
     is distinct from (old.open_time, old.close_time, old.slot_interval_minutes, old.uses_slots) then
    select (o.slot_at at time zone 'Asia/Jakarta')::time as t into v_bad
    from public.orders o
    where o.tenant_id = new.id
      and o.status in ('pending', 'confirmed', 'preparing', 'ready')
      and not o.is_pre_order
      and (
        (o.slot_at at time zone 'Asia/Jakarta')::time < new.open_time
        or (o.slot_at at time zone 'Asia/Jakarta')::time >= new.close_time
        or (new.uses_slots
            and (extract(epoch from (o.slot_at at time zone 'Asia/Jakarta')::time - new.open_time) / 60)::integer
                % new.slot_interval_minutes <> 0)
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
      and not o.is_pre_order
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

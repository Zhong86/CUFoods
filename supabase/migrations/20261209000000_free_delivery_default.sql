-- Free delivery is optional: free_delivery_min_items defaults to 0, which means delivery
-- is never free (instead of null). Shops that don't deliver can leave it at 0.

-- the old check (1–100) has to go before existing rows can be set to 0
alter table public.tenants drop constraint tenants_free_delivery_min_items_check;
update public.tenants set free_delivery_min_items = 0 where free_delivery_min_items is null;
alter table public.tenants
  alter column free_delivery_min_items set default 0,
  alter column free_delivery_min_items set not null,
  add constraint tenants_free_delivery_min_items_check check (free_delivery_min_items between 0 and 100);

-- ---------------------------------------------------------------------------
-- place_order: as in *_ordering_options.sql, with 0 meaning "never free".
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
     and (v_tenant.free_delivery_min_items = 0 or v_portions < v_tenant.free_delivery_min_items) then
    v_delivery_fee := v_tenant.delivery_fee;
  end if;

  update public.orders
  set subtotal = v_subtotal, delivery_fee = v_delivery_fee, total = v_subtotal + v_delivery_fee
  where id = v_order_id;

  return v_order_id;
end;
$$;


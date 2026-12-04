-- Pre-order (PO) mode for shops with limited stock. Instead of same-day slots that repeat
-- every cycle, the shop sells a fixed number of portions (all menu items together) that
-- students collect on one date, during the shop's hours that day.
--   * order_mode 'cycle' (default) keeps the existing slot behaviour
--   * order_mode 'po' needs po_stock and po_date; every PO order gets the same slot_at:
--     po_date at open_time (WIB). Ordering closes lead_time_minutes before that.
--   * order numbers restart per pickup day (not per day placed), so PO orders placed on
--     different days never share a number at the counter

create type public.order_mode as enum ('cycle', 'po');

alter table public.tenants
  add column order_mode public.order_mode not null default 'cycle',
  add column po_stock integer check (po_stock between 1 and 5000),
  add column po_date date,
  add constraint tenants_po_complete check (order_mode <> 'po' or (po_stock is not null and po_date is not null));

grant update (order_mode, po_stock, po_date) on public.tenants to authenticated;

-- The pickup moment of a shop's current PO (null when it has none set).
create function public.po_slot(p_tenant public.tenants)
returns timestamptz
language sql
stable
as $$
  select (p_tenant.po_date + p_tenant.open_time) at time zone 'Asia/Jakarta';
$$;

-- Portions already ordered (not cancelled) for a slot. Students can't read other
-- students' orders, so this exposes the count only.
create function public.portions_at(p_tenant_id uuid, p_slot_at timestamptz)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(i.quantity), 0)::integer
  from public.orders o
  join public.order_items i on i.order_id = o.id
  where o.tenant_id = p_tenant_id and o.slot_at = p_slot_at and o.status <> 'cancelled';
$$;

-- Portions sold in the shop's current PO (0 when it has none).
create function public.po_sold(p_tenant_id uuid)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(public.portions_at(t.id, public.po_slot(t)), 0)
  from public.tenants t
  where t.id = p_tenant_id;
$$;

-- ---------------------------------------------------------------------------
-- Guard PO changes: students' pickup date can't move under them, and the stock can't
-- drop below what is already sold.
-- ---------------------------------------------------------------------------
create function public.check_po_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_count integer;
  v_sold integer;
begin
  if old.po_date is not null
     and (new.po_date, new.open_time) is distinct from (old.po_date, old.open_time) then
    select count(*) into v_count
    from public.orders
    where tenant_id = new.id
      and slot_at = public.po_slot(old)
      and status in ('pending', 'confirmed', 'preparing', 'ready');
    if v_count > 0 then
      raise exception 'PO_IN_USE:% %', to_char(old.po_date, 'DD/MM'), v_count;
    end if;
  end if;

  if new.order_mode = 'po' and new.po_stock is not null then
    v_sold := public.portions_at(new.id, public.po_slot(new));
    if new.po_stock < v_sold then
      raise exception 'STOCK_BELOW_SOLD:%', v_sold;
    end if;
  end if;

  return new;
end;
$$;

create trigger tenants_guard_po
  before update on public.tenants
  for each row execute function public.check_po_change();

-- ---------------------------------------------------------------------------
-- Order numbers restart per pickup day. For same-day slots that is the day placed, as
-- before; for PO orders it is the PO date.
-- ---------------------------------------------------------------------------
create or replace function public.assign_order_number()
returns trigger
language plpgsql
as $$
begin
  new.order_date := (new.slot_at at time zone 'Asia/Jakarta')::date;
  -- serialise numbering per shop per day so two orders never get the same number
  perform pg_advisory_xact_lock(hashtext(new.tenant_id::text || new.order_date::text));
  select coalesce(max(order_no), 0) + 1 into new.order_no
  from public.orders
  where tenant_id = new.tenant_id and order_date = new.order_date;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- place_order: in PO mode the slot is the PO's pickup moment (p_slot_at is ignored and
-- may be null), and the order must fit in the remaining stock.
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
  v_portions integer := 0;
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

  if v_tenant.order_mode = 'po' then
    v_slot_at := public.po_slot(v_tenant);
    if v_slot_at < now() + make_interval(mins => v_tenant.lead_time_minutes) then
      raise exception 'This pre-order is closed';
    end if;
    v_sold := public.portions_at(p_tenant_id, v_slot_at);
    if v_sold >= v_tenant.po_stock then
      raise exception 'Sold out';
    end if;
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
    if extract(second from v_local) <> 0
       or v_slot_min < v_open_min
       or v_slot_min >= v_close_min
       or (v_slot_min - v_open_min) % v_tenant.slot_interval_minutes <> 0 then
      raise exception 'Invalid time slot';
    end if;

    select count(*) into v_booked
    from public.orders
    where tenant_id = p_tenant_id and slot_at = v_slot_at and status <> 'cancelled';

    if v_booked >= public.slot_quota_at(p_tenant_id, v_local::time) then
      raise exception 'This slot is full';
    end if;
  end if;

  if p_payment_method = 'qris' and v_tenant.qris_image_url is null then
    raise exception 'This tenant does not accept QRIS';
  end if;

  insert into public.orders (student_id, tenant_id, fulfillment, slot_at, delivery_address, notes, payment_method)
  values (auth.uid(), p_tenant_id, p_fulfillment, v_slot_at, p_delivery_address, p_notes, p_payment_method)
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
    v_portions := v_portions + v_qty;
  end loop;

  if v_subtotal = 0 then
    raise exception 'Order is empty';
  end if;

  -- the message carries what is left so the app can say how many can still be ordered
  if v_tenant.order_mode = 'po' and v_sold + v_portions > v_tenant.po_stock then
    raise exception 'Not enough stock:%', v_tenant.po_stock - v_sold;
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

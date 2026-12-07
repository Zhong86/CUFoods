-- Pre-order (PO) moves from the shop to the menu item. A shop no longer switches between
-- "cycle" and "po": each menu item is either regular (ordered for a same-day slot, as
-- before) or a PO item with
--   * an ordering window: po_opens_at .. po_closes_at; outside it nothing is accepted
--   * a pickup date: students collect on po_pickup_date during the shop's hours (the
--     order's slot is that date at open_time, WIB), by pickup, delivery or dine-in
--   * an optional stock (portions of this item for that pickup date)
-- One order is either all regular or all PO items with the same pickup date.
-- PO orders are paid first: QRIS or transfer only, the proof can be sent while the order
-- is still pending, and the shop can accept it only once it is paid. Unpaid PO orders
-- cancel themselves after 30 minutes ('not_paid').

create type public.menu_type as enum ('regular', 'po');

alter table public.menu_items
  add column menu_type public.menu_type not null default 'regular',
  add column po_opens_at timestamptz,
  add column po_closes_at timestamptz,
  add column po_pickup_date date,
  add column po_stock integer check (po_stock between 1 and 5000),
  add constraint menu_items_po_complete check (
    menu_type <> 'po'
    or (po_opens_at is not null and po_closes_at is not null and po_pickup_date is not null
        and po_opens_at < po_closes_at)
  );

alter table public.orders add column is_pre_order boolean not null default false;

-- ---------------------------------------------------------------------------
-- Carry over shops that were in PO mode: their items become PO items for the same
-- pickup date, open from now until the old closing moment. The old stock was shared by
-- all items and can't be split, so the items start without a limit.
-- ---------------------------------------------------------------------------
update public.orders o
set is_pre_order = true
from public.tenants t
where t.id = o.tenant_id and t.order_mode = 'po' and t.po_date is not null
  and o.slot_at = public.po_slot(t);

update public.menu_items m
set menu_type = 'po',
    po_pickup_date = t.po_date,
    po_closes_at = public.po_slot(t) - make_interval(mins => t.lead_time_minutes),
    po_opens_at = least(now(), public.po_slot(t) - make_interval(mins => t.lead_time_minutes) - interval '1 minute')
from public.tenants t
where t.id = m.tenant_id and t.order_mode = 'po' and t.po_date is not null;

drop trigger tenants_guard_po on public.tenants;
drop function public.check_po_change();
drop function public.po_sold(uuid);
alter table public.tenants
  drop constraint tenants_po_complete,
  drop column order_mode,
  drop column po_stock,
  drop column po_date;
drop function public.po_slot(public.tenants);
drop function public.portions_at(uuid, timestamptz);
drop type public.order_mode;

-- ---------------------------------------------------------------------------
-- Portions of a PO item ordered (not cancelled) for a pickup date. Students can't read
-- other students' orders, so this exposes the counts only.
-- ---------------------------------------------------------------------------
create function public.po_item_sold(p_menu_item_id uuid, p_pickup_date date)
returns integer
language sql
stable
security definer set search_path = public
as $$
  select coalesce(sum(i.quantity), 0)::integer
  from public.order_items i
  join public.orders o on o.id = i.order_id
  where i.menu_item_id = p_menu_item_id
    and o.is_pre_order
    and o.order_date = p_pickup_date
    and o.status <> 'cancelled';
$$;

-- Sold portions of each of a shop's PO items, for their current pickup date.
create function public.po_sold(p_tenant_id uuid)
returns table (menu_item_id uuid, sold integer)
language sql
stable
security definer set search_path = public
as $$
  select m.id, public.po_item_sold(m.id, m.po_pickup_date)
  from public.menu_items m
  where m.tenant_id = p_tenant_id and m.menu_type = 'po';
$$;

grant execute on function public.po_item_sold(uuid, date) to anon, authenticated;
grant execute on function public.po_sold(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Guard PO items: the pickup date can't move (or the item stop being PO) while orders
-- wait for it, and the stock can't drop below what is sold.
-- ---------------------------------------------------------------------------
create function public.check_po_item_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_count integer;
  v_sold integer;
begin
  if old.menu_type = 'po'
     and (new.menu_type, new.po_pickup_date) is distinct from (old.menu_type, old.po_pickup_date) then
    select count(distinct o.id) into v_count
    from public.orders o
    join public.order_items i on i.order_id = o.id
    where i.menu_item_id = old.id
      and o.is_pre_order
      and o.order_date = old.po_pickup_date
      and o.status in ('pending', 'confirmed', 'preparing', 'ready');
    if v_count > 0 then
      raise exception 'PO_IN_USE:% %', to_char(old.po_pickup_date, 'DD/MM'), v_count;
    end if;
  end if;

  if new.menu_type = 'po' and new.po_stock is not null then
    v_sold := public.po_item_sold(new.id, new.po_pickup_date);
    if new.po_stock < v_sold then
      raise exception 'STOCK_BELOW_SOLD:%', v_sold;
    end if;
  end if;

  return new;
end;
$$;

create trigger menu_items_guard_po
  before update on public.menu_items
  for each row execute function public.check_po_item_change();

-- ---------------------------------------------------------------------------
-- Same-day slot counts leave PO orders out: they share a slot moment with regular
-- orders at opening time but don't use the slot's quota.
-- ---------------------------------------------------------------------------
create or replace function public.slot_bookings(p_tenant_id uuid, p_date date default (now() at time zone 'Asia/Jakarta')::date)
returns table (slot_at timestamptz, booked integer)
language sql
stable
security definer set search_path = public
as $$
  select o.slot_at, count(*)::integer
  from public.orders o
  where o.tenant_id = p_tenant_id
    and o.status <> 'cancelled'
    and not o.is_pre_order
    and (o.slot_at at time zone 'Asia/Jakarta')::date = p_date
  group by o.slot_at;
$$;

-- ---------------------------------------------------------------------------
-- place_order: the items decide the kind of order. Regular items need a same-day slot
-- as before; PO items take their pickup date (p_slot_at is ignored and may be null),
-- must be inside their window and stock, and are paid online.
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
    if extract(second from v_local) <> 0
       or v_slot_min < v_open_min
       or v_slot_min >= v_close_min
       or (v_slot_min - v_open_min) % v_tenant.slot_interval_minutes <> 0 then
      raise exception 'Invalid time slot';
    end if;

    select count(*) into v_booked
    from public.orders
    where tenant_id = p_tenant_id and slot_at = v_slot_at and status <> 'cancelled' and not is_pre_order;

    if v_booked >= public.slot_quota_at(p_tenant_id, v_local::time) then
      raise exception 'This slot is full';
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

-- ---------------------------------------------------------------------------
-- Pay first: a pending PO order can be paid, and is accepted only once it is.
-- ---------------------------------------------------------------------------
create or replace function public.submit_payment_proof(p_order_id uuid, p_path text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_path is null or p_path not like p_order_id::text || '/%' then
    raise exception 'Invalid proof file';
  end if;

  -- a regular order is paid once the shop has accepted (a pending one may be rejected);
  -- a pre-order is paid before the shop accepts it
  update public.orders
  set payment_proof_path = p_path, paid_at = now()
  where id = p_order_id
    and student_id = auth.uid()
    and payment_method <> 'cash'
    and status <> 'cancelled'
    and (status <> 'pending' or is_pre_order);

  if not found then
    raise exception 'This order can''t be marked as paid';
  end if;
end;
$$;

create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select o.* into v_order
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  where o.id = p_order_id and t.owner_id = auth.uid()
  for update of o;

  if not found then
    raise exception 'Order not found';
  end if;

  if not (
    (v_order.status = 'pending' and p_status in ('confirmed', 'cancelled'))
    or (v_order.status = 'confirmed' and p_status in ('ready', 'cancelled'))
    or (v_order.status = 'preparing' and p_status = 'ready')
    or (v_order.status = 'ready' and p_status in ('completed', 'unclaimed'))
  ) then
    raise exception 'Can''t change an order from % to %', v_order.status, p_status;
  end if;

  if p_status = 'confirmed' and v_order.is_pre_order and v_order.paid_at is null then
    raise exception 'This pre-order is not paid yet';
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Auto-cancel: an unpaid pre-order after 30 minutes (or 15 minutes before pickup);
-- everything else as before, when the shop doesn't accept it in time.
-- ---------------------------------------------------------------------------
create or replace function public.expire_unaccepted_orders()
returns integer
language sql
security definer set search_path = public
as $$
  with not_paid as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_paid'
    where status = 'pending'
      and is_pre_order and paid_at is null
      and (now() >= created_at + interval '30 minutes' or now() >= slot_at - interval '15 minutes')
    returning 1
  ), not_accepted as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_accepted'
    where status = 'pending'
      and not (is_pre_order and paid_at is null)
      and now() >= slot_at - interval '15 minutes'
      and now() >= created_at + interval '5 minutes'
    returning 1
  )
  select ((select count(*) from not_paid) + (select count(*) from not_accepted))::integer;
$$;

-- ---------------------------------------------------------------------------
-- Shop changes: a pre-order keeps the slot it was placed with (its pickup date at the
-- opening time of then), so new hours or a new cycle no longer have to fit it, and it
-- never counts toward a slot's quota.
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

  -- schedule changed: every unfinished order must still sit on the new cycle
  if (new.open_time, new.close_time, new.slot_interval_minutes)
     is distinct from (old.open_time, old.close_time, old.slot_interval_minutes) then
    select (o.slot_at at time zone 'Asia/Jakarta')::time as t into v_bad
    from public.orders o
    where o.tenant_id = new.id
      and o.status in ('pending', 'confirmed', 'preparing', 'ready')
      and not o.is_pre_order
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

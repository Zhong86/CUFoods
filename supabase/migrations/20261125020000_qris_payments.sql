-- Payments without a gateway: the tenant shows a static QRIS code, the student pays in
-- their own app, keeps the screenshot as proof and marks the order as paid. Nothing here
-- verifies the money; the tenant checks the student's proof at handover.

create type public.payment_method as enum ('cash', 'qris');

-- the tenant's QRIS image (stored in the menu-images bucket, in the tenant's folder)
alter table public.tenants add column qris_image_url text;
grant update (qris_image_url) on public.tenants to authenticated;

alter table public.orders
  add column payment_method public.payment_method not null default 'cash',
  -- set by the student ("I've paid"); only meaningful for QRIS
  add column paid_at timestamptz;

-- The student says they've paid by QRIS. Not verified: they keep the proof.
create function public.mark_order_paid(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.orders
  set paid_at = coalesce(paid_at, now())
  where id = p_order_id
    and student_id = auth.uid()
    and payment_method = 'qris'
    and status <> 'cancelled';

  if not found then
    raise exception 'This order can''t be marked as paid';
  end if;
end;
$$;

revoke execute on function public.mark_order_paid(uuid) from public, anon;
grant execute on function public.mark_order_paid(uuid) to authenticated;

-- place_order gains a payment method. Dropped first: adding a parameter would
-- otherwise create a second, ambiguous overload.
drop function public.place_order(uuid, public.fulfillment_type, timestamptz, jsonb, text, text);

create function public.place_order(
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

revoke execute on function public.place_order(uuid, public.fulfillment_type, timestamptz, jsonb, text, text, public.payment_method) from public, anon;
grant execute on function public.place_order(uuid, public.fulfillment_type, timestamptz, jsonb, text, text, public.payment_method) to authenticated;

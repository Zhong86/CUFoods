-- Payments and order steps, simplified:
--   * three steps: pending -> confirmed -> ready (then completed). "preparing" is no
--     longer used; the enum value stays so old rows and clients keep working.
--   * bank transfer next to QRIS: the shop adds its account number
--   * a non-cash order is marked paid only by uploading a proof image, which the shop
--     sees on its dashboard (private bucket, readable by the student and the shop)

-- ---------------------------------------------------------------------------
-- Three steps
-- ---------------------------------------------------------------------------
update public.orders set status = 'confirmed' where status = 'preparing';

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
    or (v_current = 'confirmed' and p_status in ('ready', 'cancelled'))
    or (v_current = 'preparing' and p_status = 'ready')
    or (v_current = 'ready' and p_status in ('completed', 'unclaimed'))
  ) then
    raise exception 'Can''t change an order from % to %', v_current, p_status;
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

-- The student got their food: finish the order once the shop has accepted it.
create or replace function public.confirm_order_received(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_status public.order_status;
begin
  select status into v_status
  from public.orders
  where id = p_order_id and student_id = auth.uid()
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_status not in ('confirmed', 'preparing', 'ready') then
    raise exception 'This order can''t be confirmed now';
  end if;

  update public.orders set status = 'completed', received_at = now() where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Bank transfer
-- ---------------------------------------------------------------------------
alter type public.payment_method add value if not exists 'transfer';

alter table public.tenants
  add column bank_name text check (char_length(bank_name) <= 40),
  add column bank_account_number text check (bank_account_number ~ '^[0-9 -]{5,30}$'),
  add column bank_account_holder text check (char_length(bank_account_holder) <= 80),
  add constraint tenants_bank_complete check (
    (bank_name is null and bank_account_number is null and bank_account_holder is null)
    or (bank_name is not null and bank_account_number is not null and bank_account_holder is not null)
  );

grant update (bank_name, bank_account_number, bank_account_holder) on public.tenants to authenticated;

-- place_order: transfer needs the shop's account (the rest is unchanged from *_pre_orders.sql)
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
  if p_payment_method = 'transfer' and v_tenant.bank_account_number is null then
    raise exception 'This tenant does not accept bank transfer';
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

-- ---------------------------------------------------------------------------
-- Payment proof. Files live under "<order id>/<file>" in a private bucket: the
-- student who placed the order uploads, the student and the shop can read.
-- ---------------------------------------------------------------------------
alter table public.orders add column payment_proof_path text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- the order a proof file belongs to, when the caller is its student or its shop
create function public.can_see_payment_proof(object_name text, as_student boolean)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.orders o
    join public.tenants t on t.id = o.tenant_id
    where o.id::text = (storage.foldername(object_name))[1]
      and (o.student_id = auth.uid() or (not as_student and t.owner_id = auth.uid()))
  );
$$;

create policy "student uploads own payment proof" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.can_see_payment_proof(name, true));
create policy "student and shop read payment proof" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-proofs' and public.can_see_payment_proof(name, false));

-- Saying "I've paid" now requires the proof; the old call is gone.
drop function public.mark_order_paid(uuid);

create function public.submit_payment_proof(p_order_id uuid, p_path text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_path is null or p_path not like p_order_id::text || '/%' then
    raise exception 'Invalid proof file';
  end if;

  -- paid once the shop has accepted: a pending order may still be rejected
  update public.orders
  set payment_proof_path = p_path, paid_at = now()
  where id = p_order_id
    and student_id = auth.uid()
    and payment_method <> 'cash'
    and status not in ('pending', 'cancelled');

  if not found then
    raise exception 'This order can''t be marked as paid';
  end if;
end;
$$;

revoke execute on function public.submit_payment_proof(uuid, text) from public, anon;
grant execute on function public.submit_payment_proof(uuid, text) to authenticated;

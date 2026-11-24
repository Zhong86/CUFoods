-- Accounts: admin role, tenant approval, and locking down who can change roles.

-- Sign-up may only request student or tenant; admins are promoted by hand in SQL:
--   update public.profiles set role = 'admin' where id = '<user id>';
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'role' = 'tenant' then 'tenant' else 'student' end::public.user_role,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), '')
  );
  return new;
end;
$$;

-- Users may edit their name and phone, never their role.
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create policy "admin reads profiles" on public.profiles
  for select using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Tenant approval: new shops stay hidden from students until an admin approves.
-- ---------------------------------------------------------------------------
alter table public.tenants add column is_approved boolean not null default false;

drop policy "tenants are public" on public.tenants;
create policy "tenants are public" on public.tenants
  for select using ((is_active and is_approved) or owner_id = auth.uid() or public.is_admin());

-- only tenant accounts may own a shop, and owners can't approve themselves
drop policy "owner manages tenant" on public.tenants;
create policy "tenant creates own shop" on public.tenants
  for insert with check (
    owner_id = auth.uid()
    and not is_approved
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'tenant')
  );
create policy "owner updates tenant" on public.tenants
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy "owner deletes tenant" on public.tenants
  for delete using (owner_id = auth.uid());
create policy "admin manages tenants" on public.tenants
  for update using (public.is_admin()) with check (public.is_admin());

revoke update on public.tenants from anon, authenticated;
grant update (
  slug, name, cuisine, description, image_url, location,
  open_time, close_time, slot_interval_minutes, slot_quota, lead_time_minutes,
  offers_dine_in, offers_pickup, offers_delivery, delivery_fee, is_active
) on public.tenants to authenticated;

-- approving goes through this function so only admins can flip the flag
create function public.set_tenant_approval(p_tenant_id uuid, p_approved boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can approve tenants';
  end if;
  update public.tenants set is_approved = p_approved where id = p_tenant_id;
end;
$$;

revoke execute on function public.set_tenant_approval(uuid, boolean) from public, anon;
grant execute on function public.set_tenant_approval(uuid, boolean) to authenticated;

-- place_order must not accept orders for unapproved shops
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

  if v_booked >= v_tenant.slot_quota then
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

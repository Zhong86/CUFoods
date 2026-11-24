-- CU Foods initial schema
-- Times of day are stored as `time` and interpreted in Asia/Jakarta (WIB).

create type public.user_role as enum ('student', 'tenant');
create type public.fulfillment_type as enum ('dine_in', 'pickup', 'delivery');
create type public.order_status as enum (
  'pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'
);

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'student',
  full_name text,
  phone text,
  created_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name)
  values (
    new.id,
    coalesce((new.raw_user_meta_data ->> 'role')::public.user_role, 'student'),
    new.raw_user_meta_data ->> 'full_name'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Tenants
-- ---------------------------------------------------------------------------
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null unique,
  name text not null,
  cuisine text not null default '',
  description text,
  image_url text,
  location text,
  rating numeric(2, 1) not null default 0,
  review_count integer not null default 0,

  open_time time not null default '08:00',
  close_time time not null default '17:00',
  slot_interval_minutes integer not null default 30
    check (slot_interval_minutes in (10, 15, 20, 30, 45, 60)),
  slot_quota integer not null default 10 check (slot_quota > 0),
  lead_time_minutes integer not null default 30 check (lead_time_minutes >= 0),

  offers_dine_in boolean not null default false,
  offers_pickup boolean not null default true,
  offers_delivery boolean not null default false,
  delivery_fee integer not null default 0 check (delivery_fee >= 0),

  is_active boolean not null default true,
  created_at timestamptz not null default now(),

  constraint tenants_hours_valid check (open_time < close_time),
  -- a tenant must offer at least one fulfillment option
  constraint tenants_offers_something check (offers_dine_in or offers_pickup or offers_delivery)
);

create index tenants_owner_idx on public.tenants (owner_id);

-- ---------------------------------------------------------------------------
-- Menu
-- ---------------------------------------------------------------------------
create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  name text not null,
  description text,
  price integer not null check (price >= 0),
  image_url text,
  is_available boolean not null default true,
  created_at timestamptz not null default now()
);

create index menu_items_tenant_idx on public.menu_items (tenant_id);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id),
  tenant_id uuid not null references public.tenants (id),
  fulfillment public.fulfillment_type not null,
  slot_at timestamptz not null,
  status public.order_status not null default 'pending',
  subtotal integer not null default 0,
  delivery_fee integer not null default 0,
  total integer not null default 0,
  delivery_address text,
  notes text,
  created_at timestamptz not null default now()
);

create index orders_tenant_slot_idx on public.orders (tenant_id, slot_at) where status <> 'cancelled';
create index orders_student_idx on public.orders (student_id, created_at desc);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  menu_item_id uuid not null references public.menu_items (id),
  -- snapshot so later menu edits don't rewrite history
  name text not null,
  unit_price integer not null,
  quantity integer not null check (quantity > 0),
  primary key (order_id, menu_item_id)
);

-- ---------------------------------------------------------------------------
-- Slot availability (students can't read other students' orders, so expose counts only)
-- ---------------------------------------------------------------------------
create function public.slot_bookings(p_tenant_id uuid, p_date date default (now() at time zone 'Asia/Jakarta')::date)
returns table (slot_at timestamptz, booked integer)
language sql
stable
security definer set search_path = public
as $$
  select o.slot_at, count(*)::integer
  from public.orders o
  where o.tenant_id = p_tenant_id
    and o.status <> 'cancelled'
    and (o.slot_at at time zone 'Asia/Jakarta')::date = p_date
  group by o.slot_at;
$$;

-- ---------------------------------------------------------------------------
-- place_order: the only way to create an order. Locks the tenant row so two
-- students can't both take the last seat in a slot.
--   p_items: [{ "menu_item_id": uuid, "quantity": int }, ...]
-- ---------------------------------------------------------------------------
create function public.place_order(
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
  where id = p_tenant_id and is_active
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

  -- same-day booking only, and at least lead_time_minutes ahead
  if v_local::date <> (now() at time zone 'Asia/Jakarta')::date then
    raise exception 'Orders can only be scheduled for today';
  end if;
  if p_slot_at < now() + make_interval(mins => v_tenant.lead_time_minutes) then
    raise exception 'This slot is no longer available';
  end if;

  -- slot must sit exactly on the tenant's cycle within opening hours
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

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.tenants enable row level security;
alter table public.menu_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "own profile read" on public.profiles
  for select using (id = auth.uid());
create policy "own profile update" on public.profiles
  for update using (id = auth.uid());

create policy "tenants are public" on public.tenants
  for select using (is_active or owner_id = auth.uid());
create policy "owner manages tenant" on public.tenants
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "menu is public" on public.menu_items
  for select using (true);
create policy "owner manages menu" on public.menu_items
  for all using (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()))
  with check (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()));

-- orders are inserted only through place_order()
create policy "student reads own orders" on public.orders
  for select using (student_id = auth.uid());
create policy "tenant reads its orders" on public.orders
  for select using (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()));
create policy "tenant updates its orders" on public.orders
  for update using (exists (select 1 from public.tenants t where t.id = tenant_id and t.owner_id = auth.uid()));

create policy "order items follow order" on public.order_items
  for select using (exists (select 1 from public.orders o where o.id = order_id));

grant execute on function public.slot_bookings(uuid, date) to anon, authenticated;
revoke execute on function public.place_order(uuid, public.fulfillment_type, timestamptz, jsonb, text, text) from public, anon;
grant execute on function public.place_order(uuid, public.fulfillment_type, timestamptz, jsonb, text, text) to authenticated;

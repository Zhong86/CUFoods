-- CU Foods test data. FOR DEVELOPMENT ONLY — never run on production.
--
-- Run after all migrations (Supabase SQL Editor, or `supabase db reset` locally).
-- Safe to re-run: it first deletes everything it created (users @cufoods.test).
--
-- Every account below logs in with the password: CuFoods-Fxx505U64BbX
--
--   admin@cufoods.test        admin
--   bistro@cufoods.test       tenant  Local Bites Bistro  (approved, open 06.00–23.30)
--   pasta@cufoods.test        tenant  Pasta Villa         (approved)
--   bake@cufoods.test         tenant  Bake Shop           (approved, pickup/delivery)
--   sushi@cufoods.test        tenant  Sushi Wave          (approved)
--   warung@cufoods.test       tenant  Warung Nusantara    (WAITING FOR APPROVAL)
--   andi@cufoods.test         student (has orders today)
--   sari@cufoods.test         student (has orders today)
--
-- Today's orders are placed around the current WIB time at Local Bites Bistro:
-- earlier slots are completed/ready, upcoming ones pending/confirmed/preparing,
-- and one upcoming slot is filled to its quota so it shows as "Full".

begin;

-- ---------------------------------------------------------------------------
-- Clean up a previous seed
-- ---------------------------------------------------------------------------
delete from public.orders
where student_id in (select id from auth.users where email like '%@cufoods.test')
   or tenant_id in (
     select t.id from public.tenants t
     join auth.users u on u.id = t.owner_id
     where u.email like '%@cufoods.test'
   );
-- Photos uploaded while testing stay in Storage (SQL can't delete them; harmless).
-- cascades to auth.identities, profiles, tenants and menu_items
delete from auth.users where email like '%@cufoods.test';

-- ---------------------------------------------------------------------------
-- Users (the on_auth_user_created trigger creates their profiles)
-- ---------------------------------------------------------------------------
create temporary table seed_users (id uuid, email text, full_name text, role text, phone text) on commit drop;
insert into seed_users values
  ('a0000000-0000-4000-8000-000000000001', 'admin@cufoods.test',  'Admin CU Foods',  'student', null),
  ('b0000000-0000-4000-8000-000000000001', 'bistro@cufoods.test', 'Rina Wijaya',     'tenant',  '081200000001'),
  ('b0000000-0000-4000-8000-000000000002', 'pasta@cufoods.test',  'Marco Santoso',   'tenant',  '081200000002'),
  ('b0000000-0000-4000-8000-000000000003', 'bake@cufoods.test',   'Dewi Lestari',    'tenant',  '081200000003'),
  ('b0000000-0000-4000-8000-000000000004', 'sushi@cufoods.test',  'Kenji Halim',     'tenant',  '081200000004'),
  ('b0000000-0000-4000-8000-000000000005', 'warung@cufoods.test', 'Sri Rahayu',      'tenant',  '081200000005'),
  ('c0000000-0000-4000-8000-000000000001', 'andi@cufoods.test',   'Andi Pratama',    'student', '081300000001'),
  ('c0000000-0000-4000-8000-000000000002', 'sari@cufoods.test',   'Sari Nugroho',    'student', '081300000002');

-- Token columns must be '' (not NULL) or Supabase Auth fails to sign the user in.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email,
  extensions.crypt('CuFoods-Fxx505U64BbX', extensions.gen_salt('bf')), now(),
  '{"provider": "email", "providers": ["email"]}',
  jsonb_build_object('full_name', full_name, 'role', role),
  now(), now(), '', '', '', ''
from seed_users;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
       'email', now(), now(), now()
from seed_users;

update public.profiles p set phone = s.phone from seed_users s where p.id = s.id;
update public.profiles set role = 'admin' where id = 'a0000000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------
-- Shops
-- ---------------------------------------------------------------------------
insert into public.tenants (
  id, owner_id, slug, name, cuisine, description, location, rating, review_count,
  open_time, close_time, slot_interval_minutes, slot_quota, lead_time_minutes,
  offers_dine_in, offers_pickup, offers_delivery, delivery_fee, is_active, is_approved
) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001',
   'local-bites-bistro', 'Local Bites Bistro', 'Masakan Rumahan',
   'Home-style Indonesian plates, cooked fresh every cycle.', 'Food Court, stall 1', 0, 0,
   '06:00', '23:30', 30, 5, 15, true, true, true, 5000, true, true),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000002',
   'pasta-villa', 'Pasta Villa', 'Italia',
   'Fresh pasta tossed to order.', 'Food Court, stall 2', 0, 0,
   '10:00', '20:00', 15, 6, 20, true, true, false, 0, true, true),
  ('d0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000003',
   'bake-shop', 'Bake Shop', 'Roti & Kopi',
   'Pastries baked every morning, coffee all day.', 'Library lobby', 0, 0,
   '07:00', '18:00', 30, 10, 15, false, true, true, 3000, true, true),
  ('d0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000004',
   'sushi-wave', 'Sushi Wave', 'Jepang',
   null, 'Building C, ground floor', 0, 0,
   '11:00', '21:00', 60, 4, 30, true, true, true, 7000, true, true),
  ('d0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000005',
   'warung-nusantara', 'Warung Nusantara', 'Nusantara',
   'Nasi, mie and soto like at home.', 'Food Court, stall 5', 0, 0,
   '08:00', '17:00', 30, 15, 30, true, true, true, 4000, true, false);

-- WhatsApp numbers students can reach each shop on (fake test numbers)
update public.tenants t set contact_phone = '0812000000' || right(t.id::text, 2)
where owner_id in (select id from seed_users);

-- test shops open every day (the default closes on Sunday) so testing works any day;
-- Pasta Villa keeps Sunday closed to show the closing-day badge
update public.tenants set closed_weekdays = '{}'
where id <> 'd0000000-0000-4000-8000-000000000002' and owner_id in (select id from seed_users);

-- map pins around Universitas Ciputra Surabaya
update public.tenants t set latitude = v.lat, longitude = v.lng,
  address = 'Universitas Ciputra, CitraLand CBD Boulevard, Surabaya, Jawa Timur'
from (values
  ('d0000000-0000-4000-8000-000000000001'::uuid, -7.28560, 112.63230),
  ('d0000000-0000-4000-8000-000000000002', -7.28572, 112.63241),
  ('d0000000-0000-4000-8000-000000000003', -7.28535, 112.63205),
  ('d0000000-0000-4000-8000-000000000004', -7.28598, 112.63262),
  ('d0000000-0000-4000-8000-000000000005', -7.28566, 112.63219)
) as v(id, lat, lng)
where t.id = v.id;

-- ---------------------------------------------------------------------------
-- Menus (no photos: the app shows placeholders until tenants upload some)
-- ---------------------------------------------------------------------------
insert into public.menu_items (tenant_id, name, description, price, is_available)
select t::uuid, name, description, price, available
from (values
  ('d0000000-0000-4000-8000-000000000001', 'Seafood Paella', 'Saffron rice with prawns, squid and mussels', 45000, true),
  ('d0000000-0000-4000-8000-000000000001', 'Nasi Goreng Spesial', 'Fried rice, fried egg, chicken satay', 30000, true),
  ('d0000000-0000-4000-8000-000000000001', 'Vegetable Curry', 'Coconut curry with seasonal vegetables and rice', 28000, true),
  ('d0000000-0000-4000-8000-000000000001', 'Gourmet Burger', 'Beef patty, cheddar, caramelised onion', 42000, true),
  ('d0000000-0000-4000-8000-000000000001', 'Artisanal Bread', 'Sourdough loaf with garlic butter', 18000, false),
  ('d0000000-0000-4000-8000-000000000001', 'Iced Lemon Tea', 'Freshly brewed, lightly sweetened', 10000, true),
  ('d0000000-0000-4000-8000-000000000002', 'Spaghetti Carbonara', 'Egg yolk, pecorino, smoked beef', 38000, true),
  ('d0000000-0000-4000-8000-000000000002', 'Penne Arrabbiata', 'Spicy tomato sauce, basil', 32000, true),
  ('d0000000-0000-4000-8000-000000000002', 'Lasagna', 'Beef ragù, béchamel, mozzarella', 45000, true),
  ('d0000000-0000-4000-8000-000000000002', 'Tiramisu', 'Espresso-soaked ladyfingers', 25000, true),
  ('d0000000-0000-4000-8000-000000000003', 'Blueberry Muffin', 'Baked this morning', 15000, true),
  ('d0000000-0000-4000-8000-000000000003', 'Croissant', 'Butter croissant', 18000, true),
  ('d0000000-0000-4000-8000-000000000003', 'Iced Coffee Latte', 'Double shot', 22000, true),
  ('d0000000-0000-4000-8000-000000000003', 'Chocolate Cake', 'Slice', 25000, true),
  ('d0000000-0000-4000-8000-000000000004', 'Salmon Sushi Roll', '8 pcs', 42000, true),
  ('d0000000-0000-4000-8000-000000000004', 'Chicken Teriyaki Rice Bowl', 'With miso soup', 35000, true),
  ('d0000000-0000-4000-8000-000000000004', 'Ramen Shoyu', 'Soy broth, chashu, egg', 40000, true),
  ('d0000000-0000-4000-8000-000000000005', 'Nasi Ayam Geprek', 'Smashed fried chicken, sambal', 22000, true),
  ('d0000000-0000-4000-8000-000000000005', 'Mie Goreng Jawa', 'Javanese fried noodles', 20000, true),
  ('d0000000-0000-4000-8000-000000000005', 'Soto Ayam', 'Turmeric chicken soup with rice', 22000, true),
  ('d0000000-0000-4000-8000-000000000005', 'Es Teh Manis', 'Sweet iced tea', 5000, true)
) as m(t, name, description, price, available);

-- ---------------------------------------------------------------------------
-- Today's orders at Local Bites Bistro, relative to the current 30-min slot
-- ---------------------------------------------------------------------------
do $$
declare
  v_tenant constant uuid := 'd0000000-0000-4000-8000-000000000001';
  v_andi constant uuid := 'c0000000-0000-4000-8000-000000000001';
  v_sari constant uuid := 'c0000000-0000-4000-8000-000000000002';
  v_current timestamp := date_bin('30 minutes', now() at time zone 'Asia/Jakarta', timestamp '2000-01-01');
  v_order uuid;
  r record;
begin
  for r in
    select * from (values
      -- slot offset (in 30-min steps), student, status, fulfillment, item, qty
      (-2, v_andi, 'completed'::public.order_status, 'pickup'::public.fulfillment_type, 'Nasi Goreng Spesial', 1),
      (-1, v_sari, 'ready',     'dine_in',  'Gourmet Burger', 1),
      ( 1, v_andi, 'preparing', 'delivery', 'Seafood Paella', 2),
      ( 1, v_sari, 'confirmed', 'pickup',   'Vegetable Curry', 1),
      ( 2, v_sari, 'pending',   'pickup',   'Iced Lemon Tea', 3),
      ( 2, v_andi, 'cancelled', 'pickup',   'Gourmet Burger', 1),
      -- fills slot +3 to the quota of 5 so students see it as "Full"
      ( 3, v_andi, 'pending',   'pickup',   'Nasi Goreng Spesial', 1),
      ( 3, v_sari, 'pending',   'pickup',   'Nasi Goreng Spesial', 1),
      ( 3, v_andi, 'pending',   'dine_in',  'Vegetable Curry', 1),
      ( 3, v_sari, 'pending',   'dine_in',  'Iced Lemon Tea', 2),
      ( 3, v_andi, 'pending',   'delivery', 'Gourmet Burger', 1)
    ) as o(step, student, status, fulfillment, item, qty)
  loop
    insert into public.orders (student_id, tenant_id, fulfillment, slot_at, status, delivery_address, notes)
    values (
      r.student, v_tenant, r.fulfillment,
      (v_current + r.step * interval '30 minutes') at time zone 'Asia/Jakarta',
      r.status,
      case when r.fulfillment = 'delivery' then 'Building B, Room 302' end,
      case when r.step = 1 then 'Extra sambal please' end
    )
    returning id into v_order;

    insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity)
    select v_order, m.id, m.name, m.price, r.qty
    from public.menu_items m
    where m.tenant_id = v_tenant and m.name = r.item;

    update public.orders o
    set subtotal = s.subtotal,
        delivery_fee = case when o.fulfillment = 'delivery' then 5000 else 0 end,
        total = s.subtotal + case when o.fulfillment = 'delivery' then 5000 else 0 end
    from (select sum(unit_price * quantity)::integer as subtotal from public.order_items where order_id = v_order) s
    where o.id = v_order;
  end loop;
end;
$$;


-- ---------------------------------------------------------------------------
-- Earlier completed orders with reviews, so shops have real ratings
-- (reviews_refresh_rating keeps tenants.rating / review_count up to date)
-- ---------------------------------------------------------------------------
do $$
declare
  v_order uuid;
  r record;
begin
  for r in
    select * from (values
      ('d0000000-0000-4000-8000-000000000001'::uuid, 'c0000000-0000-4000-8000-000000000001'::uuid, 'Nasi Goreng Spesial', 5, 'Porsinya pas, sambalnya mantap!'),
      ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002', 'Gourmet Burger', 4, 'Enak, tapi agak lama di jam makan siang.'),
      ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Spaghetti Carbonara', 5, 'Creamy dan siap tepat waktu.'),
      ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000002', 'Lasagna', 4, null),
      ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000002', 'Croissant', 5, 'Croissant-nya masih hangat.'),
      ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Ramen Shoyu', 4, 'Kuahnya gurih.'),
      ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000002', 'Salmon Sushi Roll', 3, 'Lumayan, nasinya agak keras.')
    ) as x(tenant_id, student_id, item, rating, comment)
  loop
    -- yesterday noon WIB
    insert into public.orders (student_id, tenant_id, fulfillment, slot_at, status)
    values (r.student_id, r.tenant_id, 'pickup',
            ((now() at time zone 'Asia/Jakarta')::date - 1 + time '12:00') at time zone 'Asia/Jakarta',
            'completed')
    returning id into v_order;

    insert into public.order_items (order_id, menu_item_id, name, unit_price, quantity)
    select v_order, m.id, m.name, m.price, 1
    from public.menu_items m where m.tenant_id = r.tenant_id and m.name = r.item;

    update public.orders o
    set subtotal = s.subtotal, total = s.subtotal
    from (select sum(unit_price * quantity)::integer as subtotal from public.order_items where order_id = v_order) s
    where o.id = v_order;

    insert into public.reviews (order_id, tenant_id, student_id, rating, comment, reviewer_name)
    select v_order, r.tenant_id, r.student_id, r.rating, r.comment, split_part(p.full_name, ' ', 1)
    from public.profiles p where p.id = r.student_id;
  end loop;
end;
$$;

commit;

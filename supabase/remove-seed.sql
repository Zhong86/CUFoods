-- Removes everything supabase/seed.sql created: the @cufoods.test accounts, their shops,
-- menus, orders, reviews and carts. Real accounts and shops are left alone.
--
-- Paste into the Supabase SQL Editor and run. Run the preview first if you want to see
-- what will go; it changes nothing.
--
-- Note: admin@cufoods.test is removed too. Make your own account an admin first:
--   update public.profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'you@example.com');

-- ---------------------------------------------------------------------------
-- Preview (read-only)
-- ---------------------------------------------------------------------------
-- with seed_users as (select id from auth.users where email like '%@cufoods.test'),
--      seed_shops as (select id from public.tenants where owner_id in (select id from seed_users))
-- select
--   (select count(*) from seed_users) as accounts,
--   (select string_agg(name, ', ') from public.tenants where id in (select id from seed_shops)) as shops,
--   (select count(*) from public.orders
--     where student_id in (select id from seed_users) or tenant_id in (select id from seed_shops)) as orders,
--   -- real students' orders at test shops, which go with those shops
--   (select count(*) from public.orders
--     where tenant_id in (select id from seed_shops) and student_id not in (select id from seed_users))
--     as real_orders_at_test_shops;

begin;

-- orders don't cascade from their shop or student, so they go first
-- (order_items, reviews and payments go with them)
delete from public.orders
where student_id in (select id from auth.users where email like '%@cufoods.test')
   or tenant_id in (
     select t.id from public.tenants t
     join auth.users u on u.id = t.owner_id
     where u.email like '%@cufoods.test'
   );

-- cascades to auth.identities, profiles, tenants, menu_items, slot_quotas and carts
delete from auth.users where email like '%@cufoods.test';

-- Menu and shop photos uploaded while testing stay in Storage (SQL can't delete those).
-- Remove them under Storage -> menu-images if you want the space back.

select
  (select count(*) from auth.users where email like '%@cufoods.test') as test_accounts_left,
  (select count(*) from public.tenants) as shops_left;

commit;

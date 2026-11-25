-- Checks run after migrations + seed (scripts/test-db.sh). Stops at the first failure.
\set ON_ERROR_STOP 1
\pset tuples_only on
\pset format unaligned

create function pg_temp.check(label text, ok boolean) returns text language plpgsql as $$
begin
  if ok is not true then raise exception 'FAILED: %', label; end if;
  return 'ok   ' || label;
end $$;

create function pg_temp.fails_with(label text, sql text, expected text) returns text language plpgsql as $$
begin
  execute sql;
  raise exception 'FAILED: % (no error raised)', label;
exception when others then
  if sqlerrm like 'FAILED:%' or sqlerrm not ilike '%' || expected || '%' then
    raise exception 'FAILED: % (got: %)', label, sqlerrm;
  end if;
  return 'ok   ' || label || '  [' || sqlerrm || ']';
end $$;

create function pg_temp.act_as(email text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', (select id::text from auth.users u where u.email = act_as.email), false)
$$;
grant execute on all functions in schema pg_temp to authenticated;

\echo '-- seed'
select pg_temp.check('8 seed users, each with an identity',
  (select count(*) from auth.users where email like '%@cufoods.test') = 8
  and (select count(*) from auth.identities i join auth.users u on u.id = i.user_id where u.email like '%@cufoods.test') = 8);
select pg_temp.check('seed password hash verifies',
  (select encrypted_password = extensions.crypt('CuFoods-Fxx505U64BbX', encrypted_password)
   from auth.users where email = 'andi@cufoods.test'));
select pg_temp.check('roles: 1 admin, 5 tenants, 2 students',
  (select count(*) filter (where role = 'admin') = 1 and count(*) filter (where role = 'tenant') = 5
          and count(*) filter (where role = 'student') = 2 from public.profiles));
select pg_temp.check('5 shops, 21 menu items', (select count(*) from public.tenants) = 5 and (select count(*) from public.menu_items) = 21);
select pg_temp.check('order totals match their items',
  not exists (select 1 from public.orders o
              where o.subtotal <> (select sum(unit_price * quantity) from public.order_items where order_id = o.id)
                 or o.total <> o.subtotal + o.delivery_fee));

-- a bookable slot at Local Bites: today, after now + lead time, under quota
create temp table next_slot as
select s.slot from (
  select (d + t * interval '30 minutes') at time zone 'Asia/Jakarta' as slot
  from (select (now() at time zone 'Asia/Jakarta')::date + time '06:00' as d) base, generate_series(0, 34) t
) s
where s.slot >= now() + interval '15 minutes'
  and (select count(*) from public.orders o
       where o.tenant_id = 'd0000000-0000-4000-8000-000000000001' and o.slot_at = s.slot and o.status <> 'cancelled') < 5
order by s.slot limit 1;
grant select on next_slot to authenticated;

\echo '-- student'
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.check('student sees the 4 approved shops, not the pending one',
  (select count(*) from public.tenants) = 4 and not exists (select 1 from public.tenants where slug = 'warung-nusantara'));
select pg_temp.check('student sees no menu of the pending shop',
  not exists (select 1 from public.menu_items where tenant_id = 'd0000000-0000-4000-8000-000000000005'));
select pg_temp.check('student sees only their own orders',
  (select bool_and(student_id = auth.uid()) from public.orders));
select pg_temp.check('a seeded slot shows as full (5 booked)',
  exists (select 1 from public.slot_bookings('d0000000-0000-4000-8000-000000000001') where booked = 5));
select pg_temp.fails_with('student cannot make themselves admin',
  $$update public.profiles set role = 'admin'$$, 'permission denied');
select pg_temp.fails_with('student cannot order from the pending shop',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000005', 'pickup', %L, '[]')$$, (select slot from next_slot)),
  'Tenant not found');
select pg_temp.fails_with('student cannot order an unavailable item',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    (select slot from next_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Artisanal Bread'), 'quantity', 1))),
  'no longer available');
select pg_temp.check('student places an order',
  public.place_order('d0000000-0000-4000-8000-000000000001', 'delivery', (select slot from next_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Seafood Paella'), 'quantity', 2)),
    'Dorm A, room 12') is not null);
select pg_temp.check('new order: Rp 90.000 + Rp 5.000 delivery, pending',
  exists (select 1 from public.orders where slot_at = (select slot from next_slot) and student_id = auth.uid()
          and subtotal = 90000 and total = 95000 and status = 'pending'));
-- functions returning void: call them in a subquery, then check the effect
create temp table my_new_order as
  select id from public.orders where slot_at = (select slot from next_slot) and student_id = auth.uid() and status = 'pending';
select count(*) from (select public.cancel_my_order(id) from my_new_order) x \g /dev/null
select pg_temp.check('student cancels their pending order',
  (select status from public.orders where id = (select id from my_new_order)) = 'cancelled');
reset role;

\echo '-- tenant'
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select pg_temp.check('tenant sees only their shop''s orders',
  (select count(*) > 0 and bool_and(tenant_id = 'd0000000-0000-4000-8000-000000000001') from public.orders));
select pg_temp.check('tenant sees customer names',
  (select count(distinct p.full_name) from public.orders o join public.profiles p on p.id = o.student_id) = 2);
select pg_temp.fails_with('shop names are unique (ignoring case and spaces)',
  $$update public.tenants set name = ' pasta villa ' where slug = 'local-bites-bistro'$$, 'tenants_name_unique');
select pg_temp.fails_with('tenant cannot approve their own shop',
  $$update public.tenants set is_approved = true$$, 'permission denied');
select pg_temp.fails_with('tenant cannot skip order steps',
  $$select public.set_order_status((select id from public.orders where status = 'pending' limit 1), 'ready')$$, 'can''t change');
create temp table to_accept as select id from public.orders where status = 'pending' limit 1;
select count(*) from (select public.set_order_status(id, 'confirmed') from to_accept) x \g /dev/null
select pg_temp.check('tenant accepts a pending order',
  (select status from public.orders where id = (select id from to_accept)) = 'confirmed');
reset role;

select pg_temp.act_as('pasta@cufoods.test');
set role authenticated;
select pg_temp.check('another tenant sees none of those orders', (select count(*) from public.orders) = 0);
reset role;

\echo '-- admin'
select pg_temp.act_as('admin@cufoods.test');
set role authenticated;
select pg_temp.check('admin sees all 5 shops incl. pending', (select count(*) from public.tenants) = 5);
select count(*) from (select public.set_tenant_approval('d0000000-0000-4000-8000-000000000005', true)) x \g /dev/null
select pg_temp.check('admin approves the pending shop',
  (select is_approved from public.tenants where slug = 'warung-nusantara'));
reset role;

select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.check('student now sees 5 shops', (select count(*) from public.tenants) = 5);
reset role;

\echo 'all checks passed'

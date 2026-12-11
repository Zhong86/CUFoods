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

-- the seed's orders were all "placed" just now; age them so the tests' own orders
-- don't trip the 10-orders-per-10-minutes limit
update public.orders set created_at = created_at - interval '1 hour';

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
-- protecting booked orders (seed: unfinished delivery order, a full upcoming slot of 5)
create temp table full_slot as
  select slot_at, (slot_at at time zone 'Asia/Jakarta')::time as t from public.orders
  where status <> 'cancelled' group by slot_at having count(*) >= 5 limit 1;
grant select on full_slot to authenticated;
select pg_temp.fails_with('cannot switch off delivery while delivery orders are unfinished',
  $$update public.tenants set offers_delivery = false where slug = 'local-bites-bistro'$$, 'OPTION_IN_USE:delivery');
select pg_temp.fails_with('cannot move the schedule under unfinished orders',
  $$update public.tenants set open_time = '06:10' where slug = 'local-bites-bistro'$$, 'SLOT_IN_USE');
select pg_temp.fails_with('cannot lower the default quota below a full upcoming slot',
  $$update public.tenants set slot_quota = 4 where slug = 'local-bites-bistro'$$, 'QUOTA_BELOW_BOOKED');
select pg_temp.fails_with('cannot set a slot''s own quota below its bookings',
  format($$insert into public.slot_quotas values ('d0000000-0000-4000-8000-000000000001', %L, 4)$$, (select t from full_slot)),
  'QUOTA_BELOW_BOOKED');
insert into public.slot_quotas values ('d0000000-0000-4000-8000-000000000001', (select t from full_slot), 8);
select pg_temp.check('raising one slot''s quota works', public.slot_quota_at('d0000000-0000-4000-8000-000000000001', (select t from full_slot)) = 8);
-- close an upcoming slot nobody has booked
create temp table empty_slot as
select s.slot from (
  select (d + t * interval '30 minutes') at time zone 'Asia/Jakarta' as slot
  from (select (now() at time zone 'Asia/Jakarta')::date + time '06:00' as d) base, generate_series(0, 34) t
) s
where s.slot >= now() + interval '15 minutes'
  and not exists (select 1 from public.orders o where o.slot_at = s.slot and o.status <> 'cancelled')
order by s.slot limit 1;
grant select on empty_slot to authenticated;
insert into public.slot_quotas values ('d0000000-0000-4000-8000-000000000001', ((select slot from empty_slot) at time zone 'Asia/Jakarta')::time, 0);
with saved as (update public.tenants set delivery_fee = 6000 where slug = 'local-bites-bistro' returning 1)
select pg_temp.check('other settings still save', (select count(*) from saved) = 1);
reset role;

select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.check('student can now book the slot that was full',
  public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', (select slot_at from full_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))) is not null);
select pg_temp.fails_with('a slot with quota 0 is closed',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'slot is full');

-- payments: QRIS only when the shop has a QR; the student marks their own order paid
select pg_temp.fails_with('no QRIS order when the shop has no QR',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L, null, null, 'qris')$$,
    (select slot_at from full_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'does not accept QRIS');
reset role;

select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
update public.tenants set qris_image_url = 'https://example.test/qris.png' where slug = 'local-bites-bistro';
reset role;

select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
create temp table qris_order as
  select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', (select slot_at from full_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1)),
    null, null, 'qris') as id;
select pg_temp.check('QRIS order placed, not yet paid',
  (select payment_method = 'qris' and paid_at is null from public.orders where id = (select id from qris_order)));
reset role;
grant select on qris_order to authenticated;
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select pg_temp.fails_with('the shop cannot accept a QRIS order before it is paid',
  format($$select public.set_order_status(%L, 'confirmed')$$, (select id from qris_order)), 'not paid yet');
reset role;
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a proof must sit in the order''s own folder',
  format($$select public.submit_payment_proof(%L, 'someone-else/proof.jpg')$$, (select id from qris_order)),
  'Invalid proof file');
select count(*) from (select public.submit_payment_proof(id, id || '/proof.jpg') from qris_order) x \g /dev/null
select pg_temp.check('student pays their QRIS order first, while it waits for the shop',
  (select paid_at is not null and status = 'pending' and payment_proof_path = id || '/proof.jpg'
   from public.orders where id = (select id from qris_order)));
reset role;
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select count(*) from (select public.set_order_status(id, 'confirmed') from qris_order) x \g /dev/null
reset role;
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.check('the student may store a proof for their own order',
  public.can_see_payment_proof((select id from qris_order) || '/proof.jpg', true));
select pg_temp.fails_with('a cash order can''t be marked paid',
  format($$select public.submit_payment_proof(%1$L, %1$L || '/proof.jpg')$$,
    (select id from public.orders where payment_method = 'cash' and student_id = auth.uid() and status <> 'cancelled' limit 1)),
  'can''t be marked as paid');
reset role;

select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('nobody can mark someone else''s order paid',
  format($$select public.submit_payment_proof(%1$L, %1$L || '/proof.jpg')$$, (select id from qris_order)),
  'can''t be marked as paid');
select pg_temp.check('nor see another student''s proof',
  not public.can_see_payment_proof((select id from qris_order) || '/proof.jpg', false));
reset role;
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select pg_temp.check('the shop can see the proof', public.can_see_payment_proof((select id from qris_order) || '/proof.jpg', false));
select pg_temp.check('but not store one', not public.can_see_payment_proof((select id from qris_order) || '/proof.jpg', true));
reset role;

select pg_temp.act_as('pasta@cufoods.test');
set role authenticated;
select pg_temp.check('another tenant sees none of those orders',
  not exists (select 1 from public.orders where tenant_id = 'd0000000-0000-4000-8000-000000000001'));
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

\echo '-- order handling'
select pg_temp.check('daily order numbers are 1..n per shop, no gaps or repeats',
  (select count(*) = max(order_no) and count(distinct order_no) = count(*)
   from public.orders
   where tenant_id = 'd0000000-0000-4000-8000-000000000001'
     and order_date = (now() at time zone 'Asia/Jakarta')::date));

-- auto-cancel: one pending order 10 min before its slot (placed 10 min ago), one far ahead
insert into public.orders (student_id, tenant_id, fulfillment, slot_at, status, created_at)
values
  ('c0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'pickup',
   now() + interval '10 minutes', 'pending', now() - interval '10 minutes'),
  ('c0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'pickup',
   now() + interval '3 hours', 'pending', now() - interval '10 minutes');
select count(*) from (select public.expire_unaccepted_orders()) x \g /dev/null
select pg_temp.check('pending order not accepted 15 min before its slot is auto-cancelled',
  exists (select 1 from public.orders where slot_at < now() + interval '11 minutes' and slot_at > now()
          and status = 'cancelled' and cancel_reason = 'not_accepted'));
select pg_temp.check('pending order further ahead is left alone',
  exists (select 1 from public.orders where slot_at > now() + interval '2 hours' and status = 'pending'));

select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select pg_temp.fails_with('"unclaimed" only after "ready"',
  $$select public.set_order_status((select id from public.orders where status = 'pending' limit 1), 'unclaimed')$$,
  'can''t change');
create temp table to_unclaim as select id from public.orders where status = 'ready' limit 1;
grant select on to_unclaim to authenticated;
select count(*) from (select public.set_order_status(id, 'unclaimed') from to_unclaim) x \g /dev/null
select pg_temp.check('a ready order can be marked unclaimed',
  (select status = 'unclaimed' from public.orders where id = (select id from to_unclaim)));
-- close the shop on today's weekday
update public.tenants set closed_weekdays = array[extract(dow from now() at time zone 'Asia/Jakarta')::smallint]
where slug = 'local-bites-bistro';
reset role;

select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('no orders on a closing day',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'closed today');
reset role;
select pg_temp.fails_with('a shop can''t be closed every day of the week',
  $$update public.tenants set closed_weekdays = '{0,1,2,3,4,5,6}' where slug = 'local-bites-bistro'$$,
  'tenants_closed_weekdays_valid');

\echo '-- reviews'
select pg_temp.check('seeded reviews set real ratings (Pasta Villa: 5 + 4 -> 4.5 from 2)',
  (select rating = 4.5 and review_count = 2 from public.tenants where slug = 'pasta-villa'));
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('only completed orders can be reviewed',
  format($$select public.submit_review(%L, 5)$$,
    (select id from public.orders where student_id = auth.uid() and status <> 'completed' limit 1)),
  'Only completed orders');
select pg_temp.fails_with('cannot review someone else''s order',
  format($$select public.submit_review(%L, 1)$$,
    (select o.id from public.orders o join public.reviews r on r.order_id = o.id
     where r.student_id <> auth.uid() limit 1)),
  'Order not found');
select pg_temp.fails_with('cannot write reviews directly',
  $$insert into public.reviews (order_id, tenant_id, student_id, rating) select id, tenant_id, student_id, 5 from public.orders limit 1$$,
  'row-level security');
-- Sari's Sushi Wave review (3) becomes 5: average (4 + 5) / 2 = 4.5
select count(*) from (select public.submit_review(o.id, 5, 'Ternyata enak') from public.orders o
  join public.reviews r on r.order_id = o.id
  where r.student_id = auth.uid() and o.tenant_id = 'd0000000-0000-4000-8000-000000000004') x \g /dev/null
select pg_temp.check('updating a review recomputes the shop rating',
  (select rating = 4.5 and review_count = 2 from public.tenants where slug = 'sushi-wave'));
reset role;

\echo '-- receipt & reports'
-- two ready orders for Sari; the tenant finishes the first one just now
create temp table sari_ready as
with placed as (
  insert into public.orders (student_id, tenant_id, fulfillment, slot_at, status)
  select u.id, 'd0000000-0000-4000-8000-000000000001', 'pickup', now(), 'ready'
  from auth.users u, generate_series(1, 2) where u.email = 'sari@cufoods.test'
  returning id
) select id, row_number() over () as n from placed;
create temp table sari_done as select id from sari_ready where n = 1;
grant select on sari_done to authenticated;
update public.orders set status = 'completed' where id = (select id from sari_done);
-- and one of her orders from an earlier day
update public.orders set finished_at = now() - interval '2 days'
where id = (select order_id from public.reviews r join auth.users u on u.id = r.student_id
            where u.email = 'sari@cufoods.test' limit 1);
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('reports close 24 hours after the order finished',
  format($$select public.report_order_issue(%L, 'x')$$,
    (select id from public.orders where student_id = auth.uid() and status = 'completed'
       and finished_at < now() - interval '1 day' and issue_reported_at is null limit 1)),
  'window has closed');
select pg_temp.fails_with('report needs a description',
  format($$select public.report_order_issue(%L, '  ')$$, (select id from sari_done)), 'Describe');
select public.report_order_issue((select id from sari_done), 'Makanan tidak pernah sampai') \g /dev/null
select pg_temp.check('student reports a finished order',
  (select issue_reported_at is not null and issue_note = 'Makanan tidak pernah sampai'
   from public.orders where id = (select id from sari_done)));
select pg_temp.fails_with('one report per order',
  format($$select public.report_order_issue(%L, 'lagi')$$, (select id from sari_done)), 'already reported');
select pg_temp.fails_with('cannot report an active order',
  format($$select public.report_order_issue(%L, 'x')$$,
    (select id from public.orders where student_id = auth.uid() and status not in ('completed', 'unclaimed', 'cancelled') limit 1)),
  'Only finished');
select pg_temp.fails_with('student cannot resolve their own report',
  format($$select public.resolve_order_issue(%L)$$, (select id from sari_done)), 'No open report');
reset role;
select id as ready_id from sari_ready where n = 2 \gset
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.confirm_order_received(:'ready_id') \g /dev/null
select pg_temp.check('student confirms receipt of a ready order',
  (select status = 'completed' and received_at is not null and finished_at is not null
   from public.orders where id = :'ready_id'));
select pg_temp.fails_with('cannot confirm a completed order again',
  format($$select public.confirm_order_received(%L)$$, :'ready_id'), 'can''t be confirmed');
reset role;
select pg_temp.act_as((select u.email from auth.users u join public.tenants t on t.owner_id = u.id
  join public.orders o on o.tenant_id = t.id where o.id = (select id from sari_done)));
set role authenticated;
select public.resolve_order_issue((select id from sari_done)) \g /dev/null
select pg_temp.check('tenant resolves the report',
  (select issue_resolved_at is not null from public.orders where id = (select id from sari_done)));
reset role;

\echo '-- order rate limit'
-- room to book: reopen the closed slot and the shop, clear Andi's pending orders
update public.tenants set closed_weekdays = '{}' where slug = 'local-bites-bistro';
delete from public.slot_quotas
where tenant_id = 'd0000000-0000-4000-8000-000000000001' and slot_time = ((select slot from empty_slot) at time zone 'Asia/Jakarta')::time;
insert into public.slot_quotas values ('d0000000-0000-4000-8000-000000000001', ((select slot from empty_slot) at time zone 'Asia/Jakarta')::time, 20);
update public.orders set status = 'cancelled', created_at = created_at - interval '1 hour'
where student_id = (select id from auth.users where email = 'andi@cufoods.test');
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select count(*) from (
  select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1)))
  from generate_series(1, 5)) x \g /dev/null
select pg_temp.fails_with('at most 5 orders waiting for the tenant',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'Too many pending');
reset role;
update public.orders set status = 'cancelled'
where student_id = (select id from auth.users where email = 'andi@cufoods.test') and status = 'pending';
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select count(*) from (
  select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1)))
  from generate_series(1, 5)) x \g /dev/null
reset role;
update public.orders set status = 'cancelled'
where student_id = (select id from auth.users where email = 'andi@cufoods.test') and status = 'pending';
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.fails_with('at most 10 orders per 10 minutes',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    (select slot from empty_slot),
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'Too many orders');
reset role;

\echo '-- carts'
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
insert into public.carts (user_id, tenant_id, lines)
values (auth.uid(), 'd0000000-0000-4000-8000-000000000001',
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 2)));
select pg_temp.check('a student sees their own cart', (select count(*) from public.carts) = 1);
select pg_temp.fails_with('no cart for someone else',
  $$insert into public.carts (user_id, tenant_id) values ((select id from public.profiles where id <> auth.uid() limit 1), 'd0000000-0000-4000-8000-000000000001')$$,
  'row-level security');
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.check('another account does not see that cart', (select count(*) from public.carts) = 0);
reset role;

\echo '-- pre-order (PO) menu items'
-- one Bake Shop item becomes a PO item: 5 portions, collected the day after tomorrow
create temp table po_item as
select id from public.menu_items where tenant_id = 'd0000000-0000-4000-8000-000000000003' and is_available limit 1;
create temp table regular_item as
select id from public.menu_items
where tenant_id = 'd0000000-0000-4000-8000-000000000003' and is_available and id <> (select id from po_item) limit 1;
grant select on po_item, regular_item to authenticated;
update public.orders set status = 'cancelled'
where student_id = (select id from auth.users where email = 'sari@cufoods.test') and status = 'pending';
update public.orders set created_at = created_at - interval '1 hour'
where student_id = (select id from auth.users where email = 'sari@cufoods.test');
update public.tenants set bank_name = 'BCA', bank_account_number = '1234567890', bank_account_holder = 'Dewi Lestari'
where slug = 'bake-shop';
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a PO item needs a window and a pickup date',
  $$update public.menu_items set menu_type = 'po' where id = (select id from po_item)$$, 'menu_items_po_complete');
update public.menu_items
set menu_type = 'po', po_opens_at = now() - interval '1 hour', po_closes_at = now() + interval '1 day',
    po_pickup_date = (now() at time zone 'Asia/Jakarta')::date + 2, po_stock = 5
where id = (select id from po_item);
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a pre-order is paid online',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L)$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1))),
  'paid online');
select pg_temp.fails_with('PO and regular items are ordered separately',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L, null, null, 'transfer')$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1),
                      jsonb_build_object('menu_item_id', (select id from regular_item), 'quantity', 1))),
  'ordered separately');
select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null,
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 3)),
  null, null, 'transfer') as po_order \gset
select pg_temp.check('PO order lands on the pickup date at opening time, numbered for that day',
  (select o.is_pre_order and (o.slot_at at time zone 'Asia/Jakarta') = m.po_pickup_date + t.open_time
          and o.order_date = m.po_pickup_date and o.order_no = 1
   from public.orders o join public.tenants t on t.id = o.tenant_id, public.menu_items m
   where o.id = :'po_order' and m.id = (select id from po_item)));
select pg_temp.check('po_sold counts portions per item',
  (select sold = 3 from public.po_sold('d0000000-0000-4000-8000-000000000003') where menu_item_id = (select id from po_item)));
select pg_temp.check('PO orders leave the same-day slot counts alone',
  not exists (select 1 from public.slot_bookings('d0000000-0000-4000-8000-000000000003', (now() at time zone 'Asia/Jakarta')::date + 2)));
select pg_temp.fails_with('cannot order more than the stock left',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L, null, null, 'transfer')$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 3))),
  'Not enough stock:2:');
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('the shop cannot accept an unpaid pre-order',
  format($$select public.set_order_status(%L, 'confirmed')$$, :'po_order'), 'not paid yet');
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.submit_payment_proof(:'po_order', :'po_order' || '/bukti.webp') \g /dev/null
select pg_temp.check('a pending pre-order can be paid',
  (select status = 'pending' and paid_at is not null from public.orders where id = :'po_order'));
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a student cannot reject a payment',
  format($$select public.reject_payment_proof(%L, 'x')$$, :'po_order'), 'can''t be rejected');
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('rejecting a proof needs a reason',
  format($$select public.reject_payment_proof(%L, '  ')$$, :'po_order'), 'Give a reason');
select public.reject_payment_proof(:'po_order', 'Gambar bukan bukti transfer') \g /dev/null
select pg_temp.check('a rejected proof makes the order unpaid again, with the reason',
  (select paid_at is null and payment_proof_path is null and payment_reject_count = 1
          and payment_reject_note = 'Gambar bukan bukti transfer'
   from public.orders where id = :'po_order'));
select pg_temp.fails_with('a rejected pre-order cannot be accepted',
  format($$select public.set_order_status(%L, 'confirmed')$$, :'po_order'), 'not paid yet');
select pg_temp.fails_with('an unpaid proof cannot be rejected again',
  format($$select public.reject_payment_proof(%L, 'x')$$, :'po_order'), 'can''t be rejected');
reset role;
-- placed long ago, but the 30 minutes to pay restart at the rejection
update public.orders set created_at = now() - interval '45 minutes', payment_rejected_at = now() - interval '5 minutes'
where id = :'po_order';
select public.expire_unaccepted_orders() \g /dev/null
select pg_temp.check('a rejected pre-order gets a fresh 30 minutes to pay',
  (select status = 'pending' from public.orders where id = :'po_order'));
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.submit_payment_proof(:'po_order', :'po_order' || '/bukti-2.webp') \g /dev/null
select pg_temp.check('the student sends a new proof',
  (select paid_at is not null and payment_reject_count = 1 from public.orders where id = :'po_order'));
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select public.set_order_status(:'po_order', 'confirmed') \g /dev/null
select pg_temp.check('a paid pre-order can be accepted',
  (select status = 'confirmed' from public.orders where id = :'po_order'));
select pg_temp.fails_with('stock cannot drop below what is sold',
  $$update public.menu_items set po_stock = 2 where id = (select id from po_item)$$, 'STOCK_BELOW_SOLD:3');
select pg_temp.fails_with('pickup date cannot move while orders wait for it',
  $$update public.menu_items set po_pickup_date = po_pickup_date + 1 where id = (select id from po_item)$$, 'PO_IN_USE');
reset role;
-- an unpaid pre-order cancels itself after 30 minutes
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null,
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1)),
  null, null, 'transfer') as unpaid_po \gset
reset role;
select public.expire_unaccepted_orders() \g /dev/null
select pg_temp.check('an unpaid pre-order waits for payment',
  (select status = 'pending' from public.orders where id = :'unpaid_po'));
update public.orders set created_at = now() - interval '31 minutes' where id = :'unpaid_po';
select public.expire_unaccepted_orders() \g /dev/null
select pg_temp.check('an unpaid pre-order cancels itself after 30 minutes',
  (select status = 'cancelled' and cancel_reason = 'not_paid' from public.orders where id = :'unpaid_po'));
-- ordering only inside the window
update public.menu_items set po_opens_at = now() + interval '1 hour', po_closes_at = now() + interval '2 hours'
where id = (select id from po_item);
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('cannot order before the PO opens',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L, null, null, 'transfer')$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1))),
  'not open yet');
reset role;
update public.menu_items set po_opens_at = now() - interval '2 hours', po_closes_at = now() - interval '1 hour'
where id = (select id from po_item);
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('cannot order once the PO has closed',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L, null, null, 'transfer')$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1))),
  'pre-order is closed');
reset role;
update public.menu_items set po_opens_at = now() - interval '2 hours', po_closes_at = now() + interval '1 day'
where id = (select id from po_item);

\echo '-- three steps and bank transfer'
select pg_temp.check('no order is left in the old "preparing" step',
  not exists (select 1 from public.orders where status = 'preparing'));
select pg_temp.fails_with('a shop needs the full account to save it',
  $$update public.tenants set bank_name = null where slug = 'bake-shop'$$, 'tenants_bank_complete');
update public.orders set status = 'cancelled'
where student_id = (select id from auth.users where email = 'sari@cufoods.test') and status = 'pending';
update public.orders set created_at = created_at - interval '1 hour'
where student_id = (select id from auth.users where email = 'sari@cufoods.test');
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null,
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1)),
  null, null, 'transfer') as transfer_order \gset
select public.submit_payment_proof(:'transfer_order', :'transfer_order' || '/bukti.webp') \g /dev/null
select pg_temp.check('a transfer order is paid with a proof',
  (select payment_method = 'transfer' and paid_at is not null from public.orders where id = :'transfer_order'));
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select public.set_order_status(:'transfer_order', 'confirmed') \g /dev/null
select pg_temp.fails_with('no "preparing" step any more',
  format($$select public.set_order_status(%L, 'preparing')$$, :'transfer_order'), 'Can''t change');
select public.set_order_status(:'transfer_order', 'ready') \g /dev/null
select pg_temp.check('accepted orders go straight to ready',
  (select status = 'ready' from public.orders where id = :'transfer_order'));
reset role;
update public.tenants set bank_name = null, bank_account_number = null, bank_account_holder = null where slug = 'bake-shop';
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select pg_temp.fails_with('no transfer without the shop''s account',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000003', 'pickup', null, %L, null, null, 'transfer')$$,
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from po_item), 'quantity', 1))),
  'does not accept bank transfer');
reset role;

\echo '-- cash is a choice'
update public.tenants set qris_image_url = null where slug = 'bake-shop';
select pg_temp.fails_with('a shop takes at least one way to be paid',
  $$update public.tenants set accepts_cash = false where slug = 'bake-shop'$$, 'tenants_accepts_payment');
update public.tenants set bank_name = 'BCA', bank_account_number = '1234567890', bank_account_holder = 'Dewi Lestari',
  accepts_cash = false where slug = 'bake-shop';
select pg_temp.fails_with('no cash order at a shop that doesn''t take cash',
  $$insert into public.orders (student_id, tenant_id, fulfillment, slot_at, payment_method)
    values ((select id from auth.users where email = 'sari@cufoods.test'), 'd0000000-0000-4000-8000-000000000003',
            'pickup', now() + interval '1 day', 'cash')$$,
  'does not accept cash');
update public.tenants set accepts_cash = true where slug = 'bake-shop';

\echo '-- online orders are paid first'
-- a transfer order (not a pre-order) waiting for the shop, not paid yet
insert into public.orders (student_id, tenant_id, fulfillment, slot_at, payment_method)
values ((select id from auth.users where email = 'sari@cufoods.test'), 'd0000000-0000-4000-8000-000000000003',
        'pickup', now() + interval '3 hours', 'transfer')
returning id as unpaid_order \gset
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('the shop cannot accept an unpaid online order',
  format($$select public.set_order_status(%L, 'confirmed')$$, :'unpaid_order'), 'not paid yet');
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.submit_payment_proof(:'unpaid_order', :'unpaid_order' || '/bukti.webp') \g /dev/null
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select public.set_order_status(:'unpaid_order', 'confirmed') \g /dev/null
select pg_temp.check('once paid, the shop accepts it',
  (select status = 'confirmed' from public.orders where id = :'unpaid_order'));
reset role;
insert into public.orders (student_id, tenant_id, fulfillment, slot_at, payment_method, created_at)
values ((select id from auth.users where email = 'sari@cufoods.test'), 'd0000000-0000-4000-8000-000000000003',
        'pickup', now() + interval '3 hours', 'qris', now() - interval '31 minutes')
returning id as forgotten_order \gset
select public.expire_unaccepted_orders() \g /dev/null
select pg_temp.check('an unpaid online order cancels itself after 30 minutes',
  (select status = 'cancelled' and cancel_reason = 'not_paid' from public.orders where id = :'forgotten_order'));

\echo '-- online payment before preparing'
-- an accepted transfer order, not paid yet
insert into public.orders (student_id, tenant_id, fulfillment, slot_at, payment_method, status)
values ((select id from auth.users where email = 'sari@cufoods.test'), 'd0000000-0000-4000-8000-000000000003',
        'pickup', now() + interval '2 hours', 'transfer', 'confirmed')
returning id as accepted_unpaid \gset
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('an accepted online order is not prepared before it is paid',
  format($$select public.set_order_status(%L, 'ready')$$, :'accepted_unpaid'), 'not paid yet');
reset role;
select pg_temp.act_as('sari@cufoods.test');
set role authenticated;
select public.submit_payment_proof(:'accepted_unpaid', :'accepted_unpaid' || '/bukti.webp') \g /dev/null
reset role;
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select public.set_order_status(:'accepted_unpaid', 'ready') \g /dev/null
select pg_temp.check('once paid, the shop marks it ready',
  (select status = 'ready' from public.orders where id = :'accepted_unpaid'));
reset role;

\echo '-- ordering options'
-- Local Bites Bistro drops its cycle, needs 20 minutes to prepare, delivers free from 3 portions
update public.orders set status = 'cancelled', created_at = created_at - interval '1 hour'
where student_id = (select id from auth.users where email = 'andi@cufoods.test');
select lead_time_minutes as bistro_lead from public.tenants where slug = 'local-bites-bistro' \gset
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
update public.tenants set uses_slots = false, lead_time_minutes = 20, free_delivery_min_items = 3
where owner_id = auth.uid();
reset role;
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select public.place_order('d0000000-0000-4000-8000-000000000001', 'delivery',
  (select slot + interval '7 minutes' from next_slot),
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 3)),
  'Dorm A, room 12') as free_order \gset
select pg_temp.check('without the cycle any minute in opening hours can be ordered; 3 portions deliver free',
  (select slot_at = (select slot + interval '7 minutes' from next_slot) and delivery_fee = 0 and total = subtotal
   from public.orders where id = :'free_order'));
select public.place_order('d0000000-0000-4000-8000-000000000001', 'delivery',
  (select slot + interval '7 minutes' from next_slot),
  jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 2)),
  'Dorm A, room 12') as paid_order \gset
select pg_temp.check('fewer portions pay the delivery fee',
  (select o.delivery_fee = t.delivery_fee and t.delivery_fee > 0
   from public.orders o join public.tenants t on t.id = o.tenant_id where o.id = :'paid_order'));
select pg_temp.fails_with('the minimum prep time still applies without the cycle',
  format($$select public.place_order('d0000000-0000-4000-8000-000000000001', 'pickup', %L, %L)$$,
    date_trunc('minute', now()) + interval '5 minutes',
    jsonb_build_array(jsonb_build_object('menu_item_id', (select id from public.menu_items where name = 'Iced Lemon Tea'), 'quantity', 1))),
  'no longer available');
reset role;
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
select pg_temp.fails_with('the cycle cannot come back while orders sit off it',
  $$update public.tenants set uses_slots = true where owner_id = auth.uid()$$, 'SLOT_IN_USE');
reset role;
update public.orders set status = 'cancelled'
where student_id = (select id from auth.users where email = 'andi@cufoods.test') and status = 'pending';
update public.tenants set uses_slots = true, lead_time_minutes = :bistro_lead, free_delivery_min_items = 0
where slug = 'local-bites-bistro';

\echo '-- admin manages shops'
select pg_temp.act_as('admin@cufoods.test');
set role authenticated;
insert into public.menu_items (tenant_id, name, price)
values ('d0000000-0000-4000-8000-000000000002', 'Es Teh Admin', 5000);
select pg_temp.check('an admin adds a menu item to any shop',
  exists (select 1 from public.menu_items where name = 'Es Teh Admin'));
update public.menu_items set price = 6000 where name = 'Es Teh Admin';
delete from public.menu_items where name = 'Es Teh Admin';
select pg_temp.check('an admin edits and deletes it again',
  not exists (select 1 from public.menu_items where name = 'Es Teh Admin'));
select pg_temp.check('an admin reads any shop''s orders',
  (select count(distinct tenant_id) > 1 from public.orders));
update public.tenants set description = 'Diubah admin' where id = 'd0000000-0000-4000-8000-000000000002';
select pg_temp.check('an admin changes a shop''s settings',
  (select description = 'Diubah admin' from public.tenants where id = 'd0000000-0000-4000-8000-000000000002'));
reset role;
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a student still cannot add menu items',
  $$insert into public.menu_items (tenant_id, name, price) values ('d0000000-0000-4000-8000-000000000002', 'Bukan menuku', 1000)$$,
  'row-level security');
reset role;

\echo '-- admin deletes a shop'
-- Bake Shop has orders (with items, a review-able history and payment proofs), menu and carts
insert into storage.objects (bucket_id, name) values
  ('menu-images', 'd0000000-0000-4000-8000-000000000003/photo.webp'),
  ('payment-proofs', :'transfer_order' || '/bukti.webp'),
  ('menu-images', 'd0000000-0000-4000-8000-000000000001/other-shop.webp');
select pg_temp.act_as('bake@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a tenant cannot use the admin delete',
  $$select public.admin_delete_tenant('d0000000-0000-4000-8000-000000000003')$$, 'Only admins');
reset role;
select pg_temp.act_as('admin@cufoods.test');
set role authenticated;
create temp table deleted_files as
  select * from public.admin_delete_tenant('d0000000-0000-4000-8000-000000000003');
reset role;
select pg_temp.check('the shop is gone with its orders and menu',
  not exists (select 1 from public.tenants where id = 'd0000000-0000-4000-8000-000000000003')
  and not exists (select 1 from public.orders where tenant_id = 'd0000000-0000-4000-8000-000000000003')
  and not exists (select 1 from public.menu_items where tenant_id = 'd0000000-0000-4000-8000-000000000003')
  and not exists (select 1 from public.order_items where order_id = :'transfer_order'));
select pg_temp.check('its files are returned for removal, and only its files',
  (select count(*) from deleted_files) = 2
  and not exists (select 1 from deleted_files where path like 'd0000000-0000-4000-8000-000000000001/%'));
select pg_temp.check('the owner keeps their account',
  exists (select 1 from public.profiles p join auth.users u on u.id = p.id where u.email = 'bake@cufoods.test'));

\echo '-- order alerts (WhatsApp)'
select pg_temp.check('browsers no longer subscribe to push',
  to_regclass('public.push_subscriptions') is null);
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.fails_with('the webhook settings are not readable through the API',
  $$select * from private.push_webhook$$, 'permission denied');
select pg_temp.check('WhatsApp alerts are on by default',
  (select wa_notify from public.profiles where id = auth.uid()));
update public.profiles set wa_notify = false where id = auth.uid();
select pg_temp.check('a student switches their WhatsApp alerts off',
  (select not wa_notify from public.profiles where id = auth.uid()));
reset role;
select pg_temp.act_as('bistro@cufoods.test');
set role authenticated;
update public.tenants set wa_notify = false where owner_id = auth.uid();
select pg_temp.check('a shop switches its WhatsApp alerts off',
  (select not wa_notify from public.tenants where owner_id = auth.uid()));
reset role;

\echo '-- admin monitoring'
create temp table pasta_shop as select id from public.tenants where slug = 'pasta-villa';
create temp table sari_user as select id from auth.users where email = 'sari@cufoods.test';
create temp table pasta_user as select id from auth.users where email = 'pasta@cufoods.test';
grant select on pasta_shop, sari_user, pasta_user to authenticated;
select pg_temp.act_as('andi@cufoods.test');
set role authenticated;
select pg_temp.fails_with('a student cannot read the monitoring lists',
  $$select * from public.admin_list_users()$$, 'Only admins');
select pg_temp.fails_with('a student cannot delete accounts',
  format($$select public.admin_delete_account(%L)$$, (select id from sari_user)), 'Only admins');
reset role;
select pg_temp.act_as('admin@cufoods.test');
set role authenticated;
select pg_temp.check('daily counts cover the asked days, today last',
  (select count(*) = 7 and max(day) = (now() at time zone 'Asia/Jakarta')::date from public.admin_daily_counts(7))
  and (select users >= 8 from public.admin_daily_counts(7) where day = (now() at time zone 'Asia/Jakarta')::date));
select pg_temp.check('accounts are listed with their email and can be searched',
  (select count(*) = 1 and bool_and(email = 'sari@cufoods.test' and total_count = 1)
   from public.admin_list_users('sari')));
select pg_temp.check('the list filters by role',
  (select bool_and(role = 'tenant') and count(*) > 0 from public.admin_list_users('', 'tenant')));
select pg_temp.check('shops are listed with their owner''s email',
  (select owner_email = 'pasta@cufoods.test' from public.admin_list_tenants('pasta')));
select pg_temp.check('orders are listed and filter by status',
  (select count(*) > 0 and bool_and(status = 'completed') from public.admin_list_orders('', 'completed')));
select pg_temp.fails_with('an admin cannot delete their own account',
  format($$select public.admin_delete_account(%L)$$, auth.uid()), 'your own account');
select count(*) from public.admin_delete_account((select id from sari_user)) \g /dev/null
select count(*) from public.admin_delete_account((select id from pasta_user)) \g /dev/null
reset role;
select pg_temp.check('a deleted student''s orders go with the account',
  not exists (select 1 from auth.users where id = (select id from sari_user))
  and not exists (select 1 from public.profiles where id = (select id from sari_user))
  and not exists (select 1 from public.orders where student_id = (select id from sari_user)));
select pg_temp.check('a deleted owner''s shop and its orders go too',
  not exists (select 1 from auth.users where email = 'pasta@cufoods.test')
  and not exists (select 1 from public.tenants where id = (select id from pasta_shop))
  and not exists (select 1 from public.orders where tenant_id = (select id from pasta_shop)));

\echo 'all checks passed'

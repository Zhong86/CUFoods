-- Admin monitoring (/admin/monitoring): sign-ups and orders per day, searchable lists of
-- shops, accounts (with their email, which lives in auth.users) and orders, and deleting
-- an account together with everything it made.
-- All of it goes through admin-only functions: nothing here widens what other roles see.

create function private.require_admin()
returns void
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- New shops, accounts and orders per WIB day, for the last p_days days (today included)
-- ---------------------------------------------------------------------------
create function public.admin_daily_counts(p_days integer)
returns table (day date, tenants integer, users integer, orders integer)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 90);
begin
  perform private.require_admin();
  return query
  select d.day,
    (select count(*)::integer from public.tenants t
     where (t.created_at at time zone 'Asia/Jakarta')::date = d.day),
    (select count(*)::integer from public.profiles p
     where (p.created_at at time zone 'Asia/Jakarta')::date = d.day),
    (select count(*)::integer from public.orders o
     where (o.created_at at time zone 'Asia/Jakarta')::date = d.day)
  from (select (v_today - g)::date as day from generate_series(v_days - 1, 0, -1) g) d
  order by d.day;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lists, newest first. total_count is the number of matches (for paging).
-- ---------------------------------------------------------------------------
create function public.admin_list_tenants(
  p_search text default '',
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid, name text, slug text, location text, is_approved boolean, is_active boolean,
  owner_name text, owner_email text, order_count integer, created_at timestamptz,
  total_count bigint
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_q text := '%' || coalesce(trim(p_search), '') || '%';
begin
  perform private.require_admin();
  return query
  select t.id, t.name, t.slug, t.location, t.is_approved, t.is_active,
    p.full_name, u.email::text,
    (select count(*)::integer from public.orders o where o.tenant_id = t.id),
    t.created_at, count(*) over ()
  from public.tenants t
  join public.profiles p on p.id = t.owner_id
  join auth.users u on u.id = t.owner_id
  where t.name ilike v_q or coalesce(t.location, '') ilike v_q
     or coalesce(p.full_name, '') ilike v_q or u.email ilike v_q
  order by t.created_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create function public.admin_list_users(
  p_search text default '',
  p_role public.user_role default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid, email text, full_name text, phone text, role public.user_role,
  shop_name text, order_count integer, created_at timestamptz, total_count bigint
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_q text := '%' || coalesce(trim(p_search), '') || '%';
begin
  perform private.require_admin();
  return query
  select p.id, u.email::text, p.full_name, p.phone, p.role,
    (select t.name from public.tenants t where t.owner_id = p.id order by t.created_at limit 1),
    (select count(*)::integer from public.orders o where o.student_id = p.id),
    p.created_at, count(*) over ()
  from public.profiles p
  join auth.users u on u.id = p.id
  where (p_role is null or p.role = p_role)
    and (u.email ilike v_q or coalesce(p.full_name, '') ilike v_q or coalesce(p.phone, '') ilike v_q)
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create function public.admin_list_orders(
  p_search text default '',
  p_status public.order_status default null,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid, order_no integer, tenant_name text, student_name text, student_email text,
  fulfillment public.fulfillment_type, payment_method public.payment_method,
  status public.order_status, is_pre_order boolean, total integer, paid_at timestamptz,
  slot_at timestamptz, created_at timestamptz, total_count bigint
)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  v_q text := '%' || coalesce(trim(p_search), '') || '%';
begin
  perform private.require_admin();
  return query
  select o.id, o.order_no, t.name, p.full_name, u.email::text,
    o.fulfillment, o.payment_method, o.status, o.is_pre_order, o.total, o.paid_at,
    o.slot_at, o.created_at, count(*) over ()
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  left join public.profiles p on p.id = o.student_id
  left join auth.users u on u.id = o.student_id
  where (p_status is null or o.status = p_status)
    and (t.name ilike v_q or coalesce(p.full_name, '') ilike v_q
         or coalesce(u.email, '') ilike v_q or o.order_no::text = trim(coalesce(p_search, '')))
  order by o.created_at desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete an account with everything it made: its own orders (as a student), its shop
-- with that shop's orders, menu and files, its reviews, cart and push settings. Without
-- this, a deleted student's orders would stay with the shop, unnamed. Admin accounts
-- can't be deleted here (nor your own). Returns the uploaded files for the app to remove.
-- ---------------------------------------------------------------------------
create function public.admin_delete_account(p_user_id uuid)
returns table (bucket text, path text)
language plpgsql
security definer set search_path = public
as $$
declare
  v_role public.user_role;
  v_buckets text[];
  v_paths text[];
begin
  perform private.require_admin();
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account';
  end if;
  select role into v_role from public.profiles where id = p_user_id;
  if not found then
    raise exception 'Account not found';
  end if;
  if v_role = 'admin' then
    raise exception 'Admin accounts cannot be deleted here';
  end if;

  -- collected before the deletes: the shop's photos and QRIS, and payment proofs of the
  -- orders that go (the account's own, and its shop's)
  select array_agg(o.bucket_id), array_agg(o.name) into v_buckets, v_paths
  from storage.objects o
  where (o.bucket_id = 'menu-images'
         and (storage.foldername(o.name))[1] in (select id::text from public.tenants where owner_id = p_user_id))
     or (o.bucket_id = 'payment-proofs'
         and (storage.foldername(o.name))[1] in (
           select r.id::text from public.orders r
           where r.student_id = p_user_id
              or r.tenant_id in (select id from public.tenants where owner_id = p_user_id)));

  delete from public.orders where student_id = p_user_id;
  -- the shop takes its orders, menu, quotas and carts with it (foreign keys cascade)
  delete from public.tenants where owner_id = p_user_id;
  -- the profile, reviews, cart and push settings follow the auth user
  delete from auth.users where id = p_user_id;

  return query select * from unnest(coalesce(v_buckets, '{}'), coalesce(v_paths, '{}'));
end;
$$;

revoke execute on function public.admin_daily_counts(integer) from public, anon;
revoke execute on function public.admin_list_tenants(text, integer, integer) from public, anon;
revoke execute on function public.admin_list_users(text, public.user_role, integer, integer) from public, anon;
revoke execute on function public.admin_list_orders(text, public.order_status, integer, integer) from public, anon;
revoke execute on function public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_daily_counts(integer) to authenticated;
grant execute on function public.admin_list_tenants(text, integer, integer) to authenticated;
grant execute on function public.admin_list_users(text, public.user_role, integer, integer) to authenticated;
grant execute on function public.admin_list_orders(text, public.order_status, integer, integer) to authenticated;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- Order tracking: controlled status changes, who can see whom, and realtime updates.

-- ---------------------------------------------------------------------------
-- Status changes only through these functions (no direct UPDATE on orders).
-- ---------------------------------------------------------------------------
drop policy "tenant updates its orders" on public.orders;
revoke update on public.orders from anon, authenticated;

-- Tenant moves an order forward one step, or cancels it before preparing starts.
--   pending -> confirmed -> preparing -> ready -> completed
--   pending | confirmed -> cancelled
create function public.set_order_status(p_order_id uuid, p_status public.order_status)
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
    or (v_current = 'confirmed' and p_status in ('preparing', 'cancelled'))
    or (v_current = 'preparing' and p_status = 'ready')
    or (v_current = 'ready' and p_status = 'completed')
  ) then
    raise exception 'Can''t change an order from % to %', v_current, p_status;
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

-- Student cancels their own order while the tenant hasn't accepted it yet.
create function public.cancel_my_order(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.orders
  set status = 'cancelled'
  where id = p_order_id and student_id = auth.uid() and status = 'pending';

  if not found then
    raise exception 'This order can no longer be cancelled';
  end if;
end;
$$;

revoke execute on function public.set_order_status(uuid, public.order_status) from public, anon;
revoke execute on function public.cancel_my_order(uuid) from public, anon;
grant execute on function public.set_order_status(uuid, public.order_status) to authenticated;
grant execute on function public.cancel_my_order(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Visibility between students and tenants. Helper functions are security definer
-- so these policies don't recurse through each other's RLS.
-- ---------------------------------------------------------------------------

-- Students keep seeing a shop they ordered from, even after it closes.
create function public.has_ordered_from(p_tenant_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (select 1 from public.orders where tenant_id = p_tenant_id and student_id = auth.uid());
$$;

drop policy "tenants are public" on public.tenants;
create policy "tenants are public" on public.tenants
  for select using (
    (is_active and is_approved)
    or owner_id = auth.uid()
    or public.is_admin()
    or public.has_ordered_from(id)
  );

-- Tenants see the name and phone of students who ordered from them.
create function public.is_my_customer(p_profile_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.orders o
    join public.tenants t on t.id = o.tenant_id
    where o.student_id = p_profile_id and t.owner_id = auth.uid()
  );
$$;

create policy "tenant reads its customers" on public.profiles
  for select using (public.is_my_customer(id));

-- ---------------------------------------------------------------------------
-- Realtime: push order changes to the student and tenant (RLS still applies).
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end;
$$;

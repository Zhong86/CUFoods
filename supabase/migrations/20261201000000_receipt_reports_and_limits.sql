-- The student's side of finishing an order, and limits on placing orders.
--   * the student can confirm they received their food (ready -> completed)
--   * after the tenant finishes an order, the student can report it wasn't received
--   * place_order refuses order floods

-- ---------------------------------------------------------------------------
-- When an order finished, who confirmed receipt, and problem reports.
-- ---------------------------------------------------------------------------
alter table public.orders
  -- when it became completed or unclaimed (starts the report window)
  add column finished_at timestamptz,
  -- set when the student, not the tenant, confirmed they got the food
  add column received_at timestamptz,
  add column issue_reported_at timestamptz,
  add column issue_note text check (char_length(issue_note) <= 500),
  add column issue_resolved_at timestamptz;

update public.orders set finished_at = slot_at where status in ('completed', 'unclaimed');

create function public.stamp_order_finished()
returns trigger
language plpgsql
as $$
begin
  if new.status in ('completed', 'unclaimed') and old.status is distinct from new.status then
    new.finished_at := now();
  end if;
  return new;
end;
$$;

create trigger orders_stamp_finished
  before update of status on public.orders
  for each row execute function public.stamp_order_finished();

-- open reports first on the tenant's side
create index orders_open_issues_idx on public.orders (tenant_id)
  where issue_reported_at is not null and issue_resolved_at is null;

-- The student got their food: finish the order without waiting for the tenant.
create function public.confirm_order_received(p_order_id uuid)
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
  if v_status not in ('preparing', 'ready') then
    raise exception 'This order can''t be confirmed now';
  end if;

  update public.orders set status = 'completed', received_at = now() where id = p_order_id;
end;
$$;

-- The tenant finished the order (completed / unclaimed) but the student says otherwise.
-- One report per order, within 24 hours of it being finished.
create function public.report_order_issue(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_note text := nullif(trim(left(p_note, 500)), '');
begin
  if v_note is null then
    raise exception 'Describe the problem';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and student_id = auth.uid()
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status not in ('completed', 'unclaimed') then
    raise exception 'Only finished orders can be reported';
  end if;
  if v_order.issue_reported_at is not null then
    raise exception 'This order was already reported';
  end if;
  if now() > coalesce(v_order.finished_at, v_order.slot_at) + interval '24 hours' then
    raise exception 'The report window has closed';
  end if;

  update public.orders
  set issue_reported_at = now(), issue_note = v_note
  where id = p_order_id;
end;
$$;

-- The tenant has sorted out a report (refund, re-delivery, …).
create function public.resolve_order_issue(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.orders o
  set issue_resolved_at = now()
  from public.tenants t
  where o.id = p_order_id
    and t.id = o.tenant_id
    and t.owner_id = auth.uid()
    and o.issue_reported_at is not null
    and o.issue_resolved_at is null;

  if not found then
    raise exception 'No open report on this order';
  end if;
end;
$$;

revoke execute on function public.confirm_order_received(uuid) from public, anon;
revoke execute on function public.report_order_issue(uuid, text) from public, anon;
revoke execute on function public.resolve_order_issue(uuid) from public, anon;
grant execute on function public.confirm_order_received(uuid) to authenticated;
grant execute on function public.report_order_issue(uuid, text) to authenticated;
grant execute on function public.resolve_order_issue(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Rate limit: at most 10 orders per student per 10 minutes, and at most 5 orders
-- waiting for a tenant to accept at once. Only for signed-in callers (place_order);
-- the seed and the service role insert freely.
-- ---------------------------------------------------------------------------
create function public.check_order_rate_limit()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- serialise a student's inserts so parallel requests can't slip past the count
  perform pg_advisory_xact_lock(hashtext('place_order:' || new.student_id::text));

  if (select count(*) from public.orders
      where student_id = new.student_id and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Too many orders, try again later';
  end if;
  if (select count(*) from public.orders
      where student_id = new.student_id and status = 'pending') >= 5 then
    raise exception 'Too many pending orders';
  end if;
  return new;
end;
$$;

create trigger orders_rate_limit
  before insert on public.orders
  for each row execute function public.check_order_rate_limit();

-- Web push: notifications that reach people with the site closed.
--   * each browser someone allowed notifications in is saved as a push subscription
--   * every relevant order change calls the app (/api/push), which pushes to the
--     student and/or the tenant; this includes the auto-cancel run by pg_cron

-- ---------------------------------------------------------------------------
-- Push subscriptions (one per browser)
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "own push subscriptions" on public.push_subscriptions
  for select using (user_id = auth.uid());

-- Writes go through these: a browser that changes hands (sign out, sign in as someone
-- else) moves to the new account instead of failing on the old owner's row.
create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

-- signing out stops this browser's notifications for that account
create function public.forget_push_subscription(p_endpoint text)
returns void
language sql
security definer set search_path = public
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
revoke execute on function public.forget_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
grant execute on function public.forget_push_subscription(text) to authenticated;

-- ---------------------------------------------------------------------------
-- A student's own cancel is told apart from the tenant rejecting the order, so the
-- tenant hears about the first and the student isn't told about their own action.
-- ---------------------------------------------------------------------------
create or replace function public.cancel_my_order(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.orders
  set status = 'cancelled', cancel_reason = 'student'
  where id = p_order_id and student_id = auth.uid() and status = 'pending';

  if not found then
    raise exception 'This order can no longer be cancelled';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Calling the app on order changes (pg_net, asynchronous: never slows an order down)
-- ---------------------------------------------------------------------------
-- Where to call, set once per project (not readable through the API):
--   insert into private.push_webhook (url, secret)
--   values ('https://<your-site>/api/push', '<PUSH_WEBHOOK_SECRET from the app env>');
create schema if not exists private;
revoke all on schema private from public;

create table private.push_webhook (
  only_row boolean primary key default true check (only_row),
  url text not null,
  secret text not null
);

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end;
$$;

create function private.notify_order_change()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_url text;
  v_secret text;
begin
  select url, secret into v_url, v_secret from private.push_webhook;
  -- not set up yet, or no pg_net (local test databases): nothing to call
  if v_url is null or to_regnamespace('net') is null then
    return null;
  end if;

  perform net.http_post(
    url := v_url,
    body := jsonb_build_object(
      'type', tg_op,
      'record', to_jsonb(new),
      'old_record', case when tg_op = 'UPDATE' then to_jsonb(old) end
    ),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', v_secret)
  );
  return null;
end;
$$;

create trigger orders_push_insert
  after insert on public.orders
  for each row execute function private.notify_order_change();

create trigger orders_push_update
  after update on public.orders
  for each row
  when (
    old.status is distinct from new.status
    or old.paid_at is distinct from new.paid_at
    or old.received_at is distinct from new.received_at
    or old.issue_reported_at is distinct from new.issue_reported_at
  )
  execute function private.notify_order_change();

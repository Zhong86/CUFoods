-- The shop can reject a payment proof that isn't proper (a random image, the wrong
-- amount, money that never arrived). The order goes back to unpaid with the shop's
-- reason, and the student uploads a new proof:
--   * a pre-order still waiting for the shop gets a fresh 30 minutes to pay before it
--     cancels itself ('not_paid'), and can't be accepted until it is paid again
--   * an accepted order simply shows as unpaid again; the shop can still cancel it
-- payment_reject_count shows the shop how often a student's proof was rejected.

alter table public.orders
  add column payment_rejected_at timestamptz,
  add column payment_reject_note text check (char_length(payment_reject_note) <= 200),
  add column payment_reject_count integer not null default 0;

create function public.reject_payment_proof(p_order_id uuid, p_note text)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_note text := trim(coalesce(p_note, ''));
begin
  if v_note = '' then
    raise exception 'Give a reason';
  end if;

  update public.orders o
  set paid_at = null,
      payment_proof_path = null,
      payment_rejected_at = now(),
      payment_reject_note = left(v_note, 200),
      payment_reject_count = o.payment_reject_count + 1
  from public.tenants t
  where o.id = p_order_id
    and t.id = o.tenant_id
    and t.owner_id = auth.uid()
    and o.payment_method <> 'cash'
    and o.paid_at is not null
    and o.status in ('pending', 'confirmed', 'preparing', 'ready');

  if not found then
    raise exception 'This payment can''t be rejected';
  end if;
end;
$$;

revoke execute on function public.reject_payment_proof(uuid, text) from public, anon;
grant execute on function public.reject_payment_proof(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Auto-cancel: an unpaid pre-order has 30 minutes from being placed, or from its last
-- rejected proof (and never past 15 minutes before pickup).
-- ---------------------------------------------------------------------------
create or replace function public.expire_unaccepted_orders()
returns integer
language sql
security definer set search_path = public
as $$
  with not_paid as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_paid'
    where status = 'pending'
      and is_pre_order and paid_at is null
      and (now() >= greatest(created_at, coalesce(payment_rejected_at, created_at)) + interval '30 minutes'
           or now() >= slot_at - interval '15 minutes')
    returning 1
  ), not_accepted as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_accepted'
    where status = 'pending'
      and not (is_pre_order and paid_at is null)
      and now() >= slot_at - interval '15 minutes'
      and now() >= created_at + interval '5 minutes'
    returning 1
  )
  select ((select count(*) from not_paid) + (select count(*) from not_accepted))::integer;
$$;

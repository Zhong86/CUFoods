-- Every order paid online (QRIS / transfer) is paid first, as pre-orders already were:
--   student orders -> pays and uploads the proof -> shop accepts -> ready -> done
-- Cash stays: student orders -> shop accepts -> ready -> pays on handover.
-- An unpaid online order cancels itself 30 minutes after it was placed (or after its
-- last rejected proof), and never later than 15 minutes before its slot ('not_paid').

-- The proof can be sent while the order waits for the shop (or after a rejected one).
create or replace function public.submit_payment_proof(p_order_id uuid, p_path text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_path is null or p_path not like p_order_id::text || '/%' then
    raise exception 'Invalid proof file';
  end if;

  update public.orders
  set payment_proof_path = p_path, paid_at = now()
  where id = p_order_id
    and student_id = auth.uid()
    and payment_method <> 'cash'
    and status in ('pending', 'confirmed', 'preparing', 'ready');

  if not found then
    raise exception 'This order can''t be marked as paid';
  end if;
end;
$$;

-- The shop accepts an online order once it is paid (and, after a rejected proof, doesn't
-- prepare it before a new one is in).
create or replace function public.set_order_status(p_order_id uuid, p_status public.order_status)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
begin
  select o.* into v_order
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  where o.id = p_order_id and t.owner_id = auth.uid()
  for update of o;

  if not found then
    raise exception 'Order not found';
  end if;

  if not (
    (v_order.status = 'pending' and p_status in ('confirmed', 'cancelled'))
    or (v_order.status = 'confirmed' and p_status in ('ready', 'cancelled'))
    or (v_order.status = 'preparing' and p_status = 'ready')
    or (v_order.status = 'ready' and p_status in ('completed', 'unclaimed'))
  ) then
    raise exception 'Can''t change an order from % to %', v_order.status, p_status;
  end if;

  if p_status in ('confirmed', 'ready') and v_order.payment_method <> 'cash' and v_order.paid_at is null then
    raise exception 'This order is not paid yet';
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

create or replace function public.expire_unaccepted_orders()
returns integer
language sql
security definer set search_path = public
as $$
  with not_paid as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_paid'
    where status = 'pending'
      and payment_method <> 'cash' and paid_at is null
      and (now() >= greatest(created_at, coalesce(payment_rejected_at, created_at)) + interval '30 minutes'
           or now() >= slot_at - interval '15 minutes')
    returning 1
  ), not_accepted as (
    update public.orders
    set status = 'cancelled', cancel_reason = 'not_accepted'
    where status = 'pending'
      and not (payment_method <> 'cash' and paid_at is null)
      and now() >= slot_at - interval '15 minutes'
      and now() >= created_at + interval '5 minutes'
    returning 1
  )
  select ((select count(*) from not_paid) + (select count(*) from not_accepted))::integer;
$$;

-- Orders paid online follow: student orders -> shop accepts -> student pays -> shop
-- prepares (ready) -> done. The shop can't mark an unpaid QRIS/transfer order ready; it
-- can still cancel it. Cash is paid on handover and pre-orders are paid before the shop
-- accepts, both as before.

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

  if p_status = 'confirmed' and v_order.is_pre_order and v_order.paid_at is null then
    raise exception 'This pre-order is not paid yet';
  end if;

  -- an order paid online is prepared once it is paid: accepted, then paid, then ready
  if p_status = 'ready' and v_order.payment_method <> 'cash' and v_order.paid_at is null then
    raise exception 'This order is not paid yet';
  end if;

  update public.orders set status = p_status where id = p_order_id;
end;
$$;

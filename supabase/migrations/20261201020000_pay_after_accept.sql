-- QRIS is paid once the tenant has accepted the order (or on receiving it), never while
-- it is still pending: a pending order may be rejected or cancel itself.

create or replace function public.mark_order_paid(p_order_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.orders
  set paid_at = coalesce(paid_at, now())
  where id = p_order_id
    and student_id = auth.uid()
    and payment_method = 'qris'
    and status not in ('pending', 'cancelled');

  if not found then
    raise exception 'This order can''t be marked as paid';
  end if;
end;
$$;

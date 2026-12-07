-- Cash becomes a choice: a shop takes cash, QRIS and/or bank transfer, at least one.
-- Pre-orders are paid online regardless (place_order), so a shop that sells PO items
-- needs QRIS or an account; the app checks that when saving.

alter table public.tenants
  add column accepts_cash boolean not null default true,
  add constraint tenants_accepts_payment
    check (accepts_cash or qris_image_url is not null or bank_account_number is not null);

grant update (accepts_cash) on public.tenants to authenticated;

-- place_order checks QRIS and transfer itself; cash is checked here so place_order
-- doesn't have to be redefined again
create function public.check_order_cash()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.payment_method = 'cash'
     and not (select accepts_cash from public.tenants where id = new.tenant_id) then
    raise exception 'This tenant does not accept cash';
  end if;
  return new;
end;
$$;

create trigger orders_check_cash
  before insert on public.orders
  for each row execute function public.check_order_cash();

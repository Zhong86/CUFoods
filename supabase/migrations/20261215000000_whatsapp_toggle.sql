-- WhatsApp order alerts can be switched off: per shop (new orders, payments, reports to
-- the shop's number) and per account (order updates to the student's phone). On by
-- default; /api/notify skips whoever turned them off.

alter table public.tenants add column wa_notify boolean not null default true;
alter table public.profiles add column wa_notify boolean not null default true;

grant update (wa_notify) on public.tenants to authenticated;
grant update (wa_notify) on public.profiles to authenticated;

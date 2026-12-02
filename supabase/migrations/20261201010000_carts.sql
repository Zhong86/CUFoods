-- Each account's cart lives in the database, so it follows the account across devices
-- and never leaks to whoever signs in next on the same browser.

create table public.carts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  -- [{ "menu_item_id": uuid, "quantity": int }]; prices are read fresh from menu_items
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  fulfillment public.fulfillment_type,
  slot_minutes integer check (slot_minutes between 0 and 1439),
  -- WIB day the slot was picked for: slots are same-day only
  slot_day date,
  updated_at timestamptz not null default now()
);

alter table public.carts enable row level security;

create policy "own cart" on public.carts
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update, delete on public.carts to authenticated;

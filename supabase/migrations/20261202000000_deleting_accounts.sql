-- Deleting an account (Authentication -> Users) or a shop used to fail as soon as it had
-- orders: orders pointed at the shop and the student with no rule for deletes.
--   * a deleted shop takes its orders with it (their items, reviews and payments follow)
--   * a deleted student's orders stay with the shop, without a name, so its sales
--     history and income totals don't change

alter table public.orders
  drop constraint orders_tenant_id_fkey,
  add constraint orders_tenant_id_fkey
    foreign key (tenant_id) references public.tenants (id) on delete cascade;

alter table public.orders
  alter column student_id drop not null,
  drop constraint orders_student_id_fkey,
  add constraint orders_student_id_fkey
    foreign key (student_id) references public.profiles (id) on delete set null;

-- Order lines keep a copy of the item's name and price, so they no longer need the menu
-- item itself: deleting one (or the whole shop's menu) leaves past orders intact.
-- menu_item_id was part of the primary key, which can't be null: lines get their own id,
-- and one line per item per order stays a rule
alter table public.order_items
  drop constraint order_items_pkey,
  add column id uuid primary key default gen_random_uuid(),
  add constraint order_items_order_item_key unique (order_id, menu_item_id),
  alter column menu_item_id drop not null,
  drop constraint order_items_menu_item_id_fkey,
  add constraint order_items_menu_item_id_fkey
    foreign key (menu_item_id) references public.menu_items (id) on delete set null;

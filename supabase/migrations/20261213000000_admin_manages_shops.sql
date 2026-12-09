-- Admins manage any shop from /admin/tenants: its settings, payment details and menu,
-- as its owner would. Shop rows were already open to admins ("admin manages tenants");
-- this adds the menu, slot limits, uploaded images, and reading the shop's orders (the
-- settings page needs the unfinished ones per order option).

create policy "admin manages menus" on public.menu_items
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin manages slot quotas" on public.slot_quotas
  for all using (public.is_admin()) with check (public.is_admin());

create policy "admin reads orders" on public.orders
  for select using (public.is_admin());

-- menu photos and QRIS images, uploaded straight from the browser (reading and deleting
-- were added in *_admin_delete_shop.sql)
create policy "admin uploads menu images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-images' and public.is_admin());
create policy "admin updates menu images" on storage.objects
  for update to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());

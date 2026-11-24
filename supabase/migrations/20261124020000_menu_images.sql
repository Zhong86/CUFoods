-- Menu photos in Supabase Storage, and menus only visible for visible shops.

-- Public bucket: anyone can view a photo by URL; only the owning tenant can write.
-- Files live under "<tenant id>/<file>".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-images', 'menu-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create function public.owns_tenant_folder(object_name text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.tenants t
    where t.owner_id = auth.uid() and t.id::text = (storage.foldername(object_name))[1]
  );
$$;

create policy "tenant reads own images" on storage.objects
  for select to authenticated
  using (bucket_id = 'menu-images' and public.owns_tenant_folder(name));
create policy "tenant uploads own images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-images' and public.owns_tenant_folder(name));
create policy "tenant updates own images" on storage.objects
  for update to authenticated
  using (bucket_id = 'menu-images' and public.owns_tenant_folder(name));
create policy "tenant deletes own images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'menu-images' and public.owns_tenant_folder(name));

-- Menus of unapproved or closed shops are visible only to their owner and admins.
drop policy "menu is public" on public.menu_items;
create policy "menu is public" on public.menu_items
  for select using (
    exists (
      select 1 from public.tenants t
      where t.id = tenant_id
        and ((t.is_active and t.is_approved) or t.owner_id = auth.uid() or public.is_admin())
    )
  );

-- Admins can delete a shop outright (mainly to clean up test shops). The foreign keys
-- already cascade from tenants: orders (with their items and reviews), menu items, slot
-- quotas and carts all go with it. The owner's account stays and can set up a new shop.
--
-- Uploaded files aren't covered by the cascade: the function returns their paths and the
-- app removes them, which the storage policies below allow for admins.

create function public.admin_delete_tenant(p_tenant_id uuid)
returns table (bucket text, path text)
language plpgsql
security definer set search_path = public
as $$
declare
  v_buckets text[];
  v_paths text[];
begin
  if not public.is_admin() then
    raise exception 'Only admins can delete shops';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
    raise exception 'Tenant not found';
  end if;

  -- collected before the delete: payment proofs are found through the shop's orders
  select array_agg(o.bucket_id), array_agg(o.name) into v_buckets, v_paths
  from storage.objects o
  where (o.bucket_id = 'menu-images' and o.name like p_tenant_id::text || '/%')
     or (o.bucket_id = 'payment-proofs'
         and (storage.foldername(o.name))[1] in (select id::text from public.orders where tenant_id = p_tenant_id));

  delete from public.tenants where id = p_tenant_id;

  return query select * from unnest(coalesce(v_buckets, '{}'), coalesce(v_paths, '{}'));
end;
$$;

revoke execute on function public.admin_delete_tenant(uuid) from public, anon;
grant execute on function public.admin_delete_tenant(uuid) to authenticated;

-- removing a file through the storage API needs both select and delete
create policy "admin reads menu images" on storage.objects
  for select to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());
create policy "admin reads payment proofs" on storage.objects
  for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());
create policy "admin deletes menu images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'menu-images' and public.is_admin());
create policy "admin deletes payment proofs" on storage.objects
  for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());

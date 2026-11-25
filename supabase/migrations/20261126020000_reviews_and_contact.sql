-- Ratings & reviews from students, and a WhatsApp number students can reach the shop on.

-- ---------------------------------------------------------------------------
-- Shop contact for students (the tenant's own profile phone stays private)
-- ---------------------------------------------------------------------------
alter table public.tenants add column contact_phone text;
grant update (contact_phone) on public.tenants to authenticated;

-- ---------------------------------------------------------------------------
-- Reviews: one per completed order, written by the student who ordered.
-- ---------------------------------------------------------------------------
create table public.reviews (
  order_id uuid primary key references public.orders (id) on delete cascade,
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 500),
  -- first name at the time of writing; profiles aren't public
  reviewer_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reviews_tenant_idx on public.reviews (tenant_id, created_at desc);

alter table public.reviews enable row level security;

-- readable wherever the shop is readable; written only through submit_review()
create policy "reviews follow the shop" on public.reviews
  for select using (
    exists (
      select 1 from public.tenants t
      where t.id = tenant_id
        and ((t.is_active and t.is_approved) or t.owner_id = auth.uid() or public.is_admin())
    )
    or student_id = auth.uid()
  );

-- Write or update the review for one of your own completed orders.
create function public.submit_review(p_order_id uuid, p_rating integer, p_comment text default null)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_name text;
begin
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Rating must be between 1 and 5';
  end if;

  select * into v_order from public.orders where id = p_order_id and student_id = auth.uid();
  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'completed' then
    raise exception 'Only completed orders can be reviewed';
  end if;

  select split_part(coalesce(nullif(trim(full_name), ''), 'Mahasiswa'), ' ', 1) into v_name
  from public.profiles where id = auth.uid();

  insert into public.reviews (order_id, tenant_id, student_id, rating, comment, reviewer_name)
  values (p_order_id, v_order.tenant_id, auth.uid(), p_rating, nullif(trim(left(p_comment, 500)), ''), v_name)
  on conflict (order_id) do update
    set rating = excluded.rating, comment = excluded.comment, updated_at = now();
end;
$$;

revoke execute on function public.submit_review(uuid, integer, text) from public, anon;
grant execute on function public.submit_review(uuid, integer, text) to authenticated;

-- Keep tenants.rating / review_count in step with the reviews.
create function public.refresh_tenant_rating()
returns trigger
language plpgsql
security definer set search_path = public
as $$
declare
  v_tenant uuid := coalesce(new.tenant_id, old.tenant_id);
begin
  update public.tenants t
  set rating = coalesce((select round(avg(rating)::numeric, 1) from public.reviews where tenant_id = v_tenant), 0),
      review_count = (select count(*) from public.reviews where tenant_id = v_tenant)
  where t.id = v_tenant;
  return null;
end;
$$;

create trigger reviews_refresh_rating
  after insert or update or delete on public.reviews
  for each row execute function public.refresh_tenant_rating();

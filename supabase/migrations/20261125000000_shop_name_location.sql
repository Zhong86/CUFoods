-- Unique shop names, and a map location for each shop.

-- Names are unique ignoring case and surrounding spaces ("Warung Sri" = " warung sri").
create unique index tenants_name_unique on public.tenants (lower(trim(name)));

-- Picked on a map by the tenant. `location` stays as the free-text detail ("stall 4").
alter table public.tenants
  add column address text,
  add column latitude double precision,
  add column longitude double precision,
  add constraint tenants_coordinates_valid check (
    (latitude is null and longitude is null)
    or (latitude between -90 and 90 and longitude between -180 and 180)
  );

grant update (address, latitude, longitude) on public.tenants to authenticated;

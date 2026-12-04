import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MapPin, Navigation } from "lucide-react";
import { ShopMap } from "@/components/map";
import { googleMapsUrl } from "@/lib/geocode";
import { FoodImage } from "@/components/food-image";
import { MenuItemCard } from "@/components/menu-item-card";
import { OrderPanel } from "@/components/order-panel";
import { ShopPreOrder } from "@/components/pre-order-info";
import { StarRating } from "@/components/star-rating";
import { getShop, listReviews, listShopSlugs } from "@/lib/catalog";
import { OpenBadge } from "@/components/open-badge";
import { ShopReviews } from "@/components/reviews/shop-reviews";
import { priceRange } from "@/lib/format";

export async function generateStaticParams() {
  const slugs = await listShopSlugs();
  // Cache Components needs at least one param at build time; unknown slugs 404 below.
  return slugs.length ? slugs.map((slug) => ({ slug })) : [{ slug: "__placeholder__" }];
}

export default function TenantPage({ params }: PageProps<"/tenants/[slug]">) {
  return (
    <Suspense fallback={<TenantSkeleton />}>
      <TenantContent params={params} />
    </Suspense>
  );
}

function TenantSkeleton() {
  return (
    <div className="grid animate-pulse gap-6 lg:grid-cols-[1fr_340px]">
      <div className="h-64 rounded-2xl bg-brand-100" />
      <div className="h-96 rounded-2xl bg-white" />
    </div>
  );
}

async function TenantContent({ params }: Pick<PageProps<"/tenants/[slug]">, "params">) {
  const { slug } = await params;
  const shop = await getShop(slug);
  if (!shop) notFound();
  const { tenant, menu } = shop;
  const reviews = await listReviews(tenant.id);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        <header className="relative overflow-hidden rounded-2xl">
          <FoodImage
            src={tenant.image_url}
            name={tenant.name}
            className="h-48 w-full sm:h-64"
          />
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-5 text-white">
            <h1 className="text-2xl font-bold sm:text-3xl">{tenant.name}</h1>
            <p className="text-sm opacity-90">{tenant.cuisine}</p>
            <OpenBadge tenant={tenant} className="mt-1 text-sm font-medium" />
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <StarRating rating={tenant.rating} count={tenant.review_count} />
              <span>{priceRange(menu.map((m) => m.price))}</span>
              {tenant.location && (
                <a href="#lokasi" className="inline-flex items-center gap-1 hover:underline">
                  <MapPin className="size-3.5" />
                  {tenant.location}
                </a>
              )}
            </div>
          </div>
        </header>

        {tenant.description && <p className="text-muted">{tenant.description}</p>}

        <ShopPreOrder tenant={tenant} />

        {menu.length === 0 && (
          <p className="card p-6 text-center text-sm text-muted">
            Toko ini belum menambahkan menu.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {menu.map((item) => (
            <MenuItemCard key={item.id} tenant={tenant} item={item} />
          ))}
        </div>

        <ShopReviews rating={tenant.rating} count={tenant.review_count} reviews={reviews} />

        {tenant.latitude != null && tenant.longitude != null && (
          <section id="lokasi" className="card grid scroll-mt-20 gap-3 p-3 sm:grid-cols-[1fr_220px]">
            <ShopMap latitude={tenant.latitude} longitude={tenant.longitude} />
            <div className="flex flex-col justify-center gap-2 text-sm">
              <p className="inline-flex gap-1.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand-600" />
                <span>
                  {tenant.location && <span className="block font-medium">{tenant.location}</span>}
                  {tenant.address && <span className="text-muted">{tenant.address}</span>}
                </span>
              </p>
              <a
                href={googleMapsUrl(tenant.latitude, tenant.longitude)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 font-medium hover:border-brand-500"
              >
                <Navigation className="size-4" /> Buka di Google Maps
              </a>
            </div>
          </section>
        )}

      </div>

      {/* phones use the sticky cart bar instead */}
      <aside className="hidden lg:sticky lg:top-20 lg:block lg:self-start">
        <OrderPanel tenant={tenant} />
      </aside>
    </div>
  );
}

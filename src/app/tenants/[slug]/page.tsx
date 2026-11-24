import { Suspense } from "react";
import { notFound } from "next/navigation";
import { MapPin } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { MenuItemCard } from "@/components/menu-item-card";
import { OrderPanel } from "@/components/order-panel";
import { StarRating } from "@/components/star-rating";
import { getShop, listShopSlugs } from "@/lib/catalog";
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

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        <header className="relative overflow-hidden rounded-2xl">
          <FoodImage
            src={tenant.image_url}
            name={tenant.name}
            className="h-48 w-full sm:h-64"
            emojiClassName="text-8xl"
          />
          <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-5 text-white">
            <h1 className="text-2xl font-bold sm:text-3xl">{tenant.name}</h1>
            <p className="text-sm opacity-90">{tenant.cuisine}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <StarRating rating={tenant.rating} count={tenant.review_count} />
              <span>{priceRange(menu.map((m) => m.price))}</span>
              {tenant.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" />
                  {tenant.location}
                </span>
              )}
            </div>
          </div>
        </header>

        {tenant.description && <p className="text-muted">{tenant.description}</p>}

        {menu.length === 0 && (
          <p className="card p-6 text-center text-sm text-muted">
            This shop hasn&apos;t added any dishes yet.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {menu.map((item) => (
            <MenuItemCard key={item.id} tenant={tenant} item={item} />
          ))}
        </div>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <OrderPanel tenant={tenant} />
      </aside>
    </div>
  );
}

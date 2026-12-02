import Link from "next/link";
import { Clock, Store } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { StarRating } from "@/components/star-rating";
import { OpenBadge } from "@/components/open-badge";
import { TenantBrowser } from "@/components/tenant-browser";
import { listShops } from "@/lib/catalog";
import { priceRange } from "@/lib/format";

export default async function HomePage() {
  const shops = await listShops();
  const featured = shops[0];

  return (
    <div className="space-y-6">
      {featured ? (
        <Link
          href={`/tenants/${featured.tenant.slug}`}
          className="card grid overflow-hidden md:grid-cols-[2fr_1fr]"
        >
          <FoodImage
            src={featured.tenant.image_url}
            name={featured.tenant.name}
            className="h-40 w-full sm:h-56"
          />
          <div className="flex flex-col justify-center gap-1 p-5">
            <span className="text-xs font-semibold tracking-wide text-brand-600 uppercase">
              Tenant pilihan
            </span>
            <h1 className="text-2xl font-bold">{featured.tenant.name}</h1>
            <p className="text-muted">{featured.tenant.cuisine}</p>
            <p className="font-medium text-brand-600">{priceRange(featured.prices)}</p>
            <StarRating rating={featured.tenant.rating} count={featured.tenant.review_count} />
            <OpenBadge tenant={featured.tenant} className="text-sm text-muted" />
          </div>
        </Link>
      ) : (
        <div className="card flex flex-col items-center gap-2 p-10 text-center">
          <Store className="size-10 text-brand-500" />
          <h1 className="font-display text-2xl">Belum ada toko yang buka</h1>
          <p className="max-w-sm text-sm text-muted">
            Tenant kampus sedang bersiap. Punya usaha makanan?{" "}
            <Link href="/signup" className="text-brand-600 hover:underline">
              Daftar sebagai tenant
            </Link>
            .
          </p>
        </div>
      )}

      <div data-tour="slots" className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white">
        <Clock className="size-5 shrink-0 text-brand-300" />
        <p>
          Pesan untuk jam berapa pun hari ini. Makananmu siap <b>tepat</b> di jam yang kamu
          pilih, tanpa antre.
        </p>
      </div>

      {/* the banner's tenant is left out of the list, unless it would leave the list empty */}
      {shops.length > 0 && (
        <TenantBrowser
          tenants={shops}
          featuredId={shops.length > 1 ? featured?.tenant.id : undefined}
        />
      )}
    </div>
  );
}

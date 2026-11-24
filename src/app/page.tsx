import Link from "next/link";
import { Clock } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { StarRating } from "@/components/star-rating";
import { TenantBrowser } from "@/components/tenant-browser";
import { getMenu, tenants } from "@/lib/mock-data";
import { priceRange } from "@/lib/format";

export default function HomePage() {
  const summaries = tenants.map((tenant) => ({
    tenant,
    prices: getMenu(tenant.id).map((m) => m.price),
  }));
  const featured = summaries[0];
  const featuredMenu = getMenu(featured.tenant.id).slice(0, 3);

  return (
    <div className="space-y-6">
      <Link
        href={`/tenants/${featured.tenant.slug}`}
        className="card grid overflow-hidden md:grid-cols-[2fr_1fr]"
      >
        <div className="grid h-40 grid-cols-3 sm:h-56">
          {featuredMenu.map((m) => (
            <FoodImage key={m.id} src={m.image_url} name={m.name} emojiClassName="text-6xl" />
          ))}
        </div>
        <div className="flex flex-col justify-center gap-1 p-5">
          <span className="text-xs font-semibold tracking-wide text-brand-600 uppercase">
            Featured tenant
          </span>
          <h1 className="text-2xl font-bold">{featured.tenant.name}</h1>
          <p className="text-muted">{featured.tenant.cuisine}</p>
          <p className="font-medium text-brand-600">{priceRange(featured.prices)}</p>
          <StarRating rating={featured.tenant.rating} count={featured.tenant.review_count} />
        </div>
      </Link>

      <div className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white">
        <Clock className="size-5 shrink-0 text-brand-300" />
        <p>
          Pre-order for any slot later today. Your food arrives <b>exactly</b> on the slot you
          pick — no waiting in line.
        </p>
      </div>

      <TenantBrowser tenants={summaries} />
    </div>
  );
}

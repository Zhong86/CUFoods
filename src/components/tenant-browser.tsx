"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, UtensilsCrossed } from "lucide-react";
import clsx from "clsx";
import type { Fulfillment } from "@/lib/types";
import type { ShopSummary } from "@/lib/catalog";
import { FULFILLMENT_OPTIONS, offeredFulfillments } from "@/lib/scheduling";
import { formatPrice, priceRange } from "@/lib/format";
import { openStatus } from "@/lib/open-status";
import { useNowMinutes, useWeekday } from "@/lib/use-now";
import { FoodImage } from "./food-image";
import { OpenBadge } from "./open-badge";
import { StarRating } from "./star-rating";

type Sort = "rating" | "price_asc" | "price_desc" | "name";

const MAX_DISH_RESULTS = 8;

export function TenantBrowser({
  tenants,
  featuredId,
}: {
  tenants: ShopSummary[];
  /** shown in the banner above, so left out of the list unless searching/filtering */
  featuredId?: string;
}) {
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [option, setOption] = useState<Fulfillment | null>(null);
  const [sort, setSort] = useState<Sort>("rating");
  const now = useNowMinutes();
  const weekday = useWeekday();

  const q = query.trim().toLowerCase();
  const filtering = q !== "" || maxPrice !== "" || option !== null;

  // dishes from every shop matching the search, so "ayam" finds ayam geprek anywhere
  const dishes = useMemo(() => {
    if (q.length < 2) return [];
    return tenants
      .flatMap(({ tenant, dishes }) =>
        dishes.filter((d) => d.name.toLowerCase().includes(q)).map((d) => ({ ...d, tenant })),
      )
      .sort((a, b) => a.price - b.price)
      .slice(0, MAX_DISH_RESULTS);
  }, [tenants, q]);

  const visible = useMemo(() => {
    const max = Number(maxPrice) || Infinity;
    const avg = (p: number[]) => (p.length ? p.reduce((a, b) => a + b, 0) / p.length : Infinity);
    const isOpen = (s: ShopSummary) =>
      now !== null && weekday !== null && openStatus(s.tenant, now, weekday).open;
    return tenants
      .filter(({ tenant, prices, dishes }) => {
        if (!filtering && tenant.id === featuredId) return false;
        if (option && !offeredFulfillments(tenant).includes(option)) return false;
        if (prices.length && Math.min(...prices) > max) return false;
        return (
          !q ||
          tenant.name.toLowerCase().includes(q) ||
          tenant.cuisine.toLowerCase().includes(q) ||
          dishes.some((d) => d.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        // shops you can still order from today come first
        const open = Number(isOpen(b)) - Number(isOpen(a));
        if (open) return open;
        if (sort === "rating") return b.tenant.rating - a.tenant.rating;
        if (sort === "name") return a.tenant.name.localeCompare(b.tenant.name);
        const diff = avg(a.prices) - avg(b.prices) || 0; // both empty: Infinity - Infinity
        return sort === "price_asc" ? diff : -diff;
      });
  }, [tenants, q, maxPrice, option, sort, filtering, featuredId, now, weekday]);

  return (
    <div>
      <div data-tour="search" className="card flex flex-col gap-3 p-3 md:flex-row md:items-center">
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-line px-3 py-2">
          <Search className="size-4 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari makanan atau tenant, mis. ayam geprek…"
            className="w-full bg-transparent text-sm outline-none"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted">Maks.</span>
            <input
              inputMode="numeric"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))}
              placeholder="Rp"
              className="w-24 rounded-lg border border-line px-2 py-1.5"
            />
          </label>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white"
            aria-label="Urutkan"
          >
            <option value="rating">Urutkan: Rating</option>
            <option value="price_asc">Harga: Termurah</option>
            <option value="price_desc">Harga: Termahal</option>
            <option value="name">Nama</option>
          </select>
        </div>
      </div>

      <div data-tour="options" className="mt-3 flex w-fit flex-wrap gap-2">
        {FULFILLMENT_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setOption(option === value ? null : value)}
            className={clsx(
              "rounded-full border px-3 py-1 text-sm",
              option === value
                ? "border-brand-500 bg-brand-500 text-white"
                : "border-line bg-white hover:border-brand-500",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {dishes.length > 0 && (
        <section className="mt-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
            <UtensilsCrossed className="size-4 text-brand-600" /> Menu yang cocok
          </h2>
          <ul className="card divide-y divide-line">
            {dishes.map((d) => (
              <li key={`${d.tenant.id}-${d.name}`}>
                <Link
                  href={`/tenants/${d.tenant.slug}`}
                  className="flex items-center gap-3 p-3 hover:bg-brand-50"
                >
                  <FoodImage src={null} name={d.name} className="size-10 shrink-0 rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.name}</span>
                    <span className="block truncate text-xs text-muted">{d.tenant.name}</span>
                  </span>
                  <span className="text-sm font-semibold text-brand-600 tabular-nums">
                    {formatPrice(d.price)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {q !== "" && visible.length > 0 && (
        <h2 className="mt-5 mb-2 text-sm font-semibold">Tenant</h2>
      )}
      <div className={clsx("grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4", q === "" && "mt-4")}>
        {visible.map(({ tenant, prices }, i) => (
          <Link
            key={tenant.id}
            href={`/tenants/${tenant.slug}`}
            data-tour={i === 0 ? "tenant" : undefined}
            className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <FoodImage src={tenant.image_url} name={tenant.name} className="aspect-[4/3] w-full" />
            <div className="p-3">
              <h3 className="font-semibold group-hover:text-brand-600">{tenant.name}</h3>
              <p className="text-xs text-muted">{tenant.cuisine}</p>
              <p className="mt-1 text-sm font-medium text-brand-600">{priceRange(prices)}</p>
              <div className="mt-1">
                <StarRating rating={tenant.rating} count={tenant.review_count || undefined} />
              </div>
              <OpenBadge tenant={tenant} className="mt-1.5 text-[11px] leading-tight text-muted" />
              <div className="mt-2 flex flex-wrap gap-1">
                {offeredFulfillments(tenant).map((f) => (
                  <span key={f} className="rounded bg-brand-50 px-1.5 py-0.5 text-[10px] text-brand-700">
                    {FULFILLMENT_OPTIONS.find((o) => o.value === f)!.label}
                  </span>
                ))}
              </div>
            </div>
          </Link>
        ))}
      </div>
      {visible.length === 0 && dishes.length === 0 && (
        <p className="py-12 text-center text-muted">
          {q ? `Tidak ada menu atau tenant untuk "${query.trim()}".` : "Tidak ada tenant yang cocok dengan filter."}
        </p>
      )}
    </div>
  );
}

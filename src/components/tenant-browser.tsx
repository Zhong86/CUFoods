"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import clsx from "clsx";
import type { Fulfillment, Tenant } from "@/lib/types";
import { FULFILLMENT_OPTIONS, offeredFulfillments } from "@/lib/scheduling";
import { priceRange } from "@/lib/format";
import { useWeekday } from "@/lib/use-now";
import { FoodImage } from "./food-image";
import { StarRating } from "./star-rating";

export interface TenantSummary {
  tenant: Tenant;
  prices: number[];
}

type Sort = "rating" | "price_asc" | "price_desc" | "name";

export function TenantBrowser({ tenants }: { tenants: TenantSummary[] }) {
  const [query, setQuery] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [option, setOption] = useState<Fulfillment | null>(null);
  const [sort, setSort] = useState<Sort>("rating");
  const today = useWeekday();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const max = Number(maxPrice) || Infinity;
    const avg = (p: number[]) => (p.length ? p.reduce((a, b) => a + b, 0) / p.length : Infinity);
    return tenants
      .filter(({ tenant, prices }) => {
        if (option && !offeredFulfillments(tenant).includes(option)) return false;
        if (prices.length && Math.min(...prices) > max) return false;
        return (
          !q ||
          tenant.name.toLowerCase().includes(q) ||
          tenant.cuisine.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sort === "rating") return b.tenant.rating - a.tenant.rating;
        if (sort === "name") return a.tenant.name.localeCompare(b.tenant.name);
        const diff = avg(a.prices) - avg(b.prices) || 0; // both empty: Infinity - Infinity
        return sort === "price_asc" ? diff : -diff;
      });
  }, [tenants, query, maxPrice, option, sort]);

  return (
    <div>
      <div className="card flex flex-col gap-3 p-3 md:flex-row md:items-center">
        <label className="flex flex-1 items-center gap-2 rounded-xl border border-line px-3 py-2">
          <Search className="size-4 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari tenant atau jenis masakan…"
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

      <div className="mt-3 flex flex-wrap gap-2">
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

      <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {visible.map(({ tenant, prices }) => (
          <Link
            key={tenant.id}
            href={`/tenants/${tenant.slug}`}
            className="card group overflow-hidden transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <FoodImage src={tenant.image_url} name={tenant.name} className="aspect-[4/3] w-full" />
            <div className="p-3">
              <h3 className="font-semibold group-hover:text-brand-600">{tenant.name}</h3>
              {today !== null && tenant.closed_weekdays.includes(today) && (
                <span className="mt-0.5 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                  Libur hari ini
                </span>
              )}
              <p className="text-xs text-muted">{tenant.cuisine}</p>
              <p className="mt-1 text-sm font-medium text-brand-600">{priceRange(prices)}</p>
              <div className="mt-1 flex items-center justify-between">
                <StarRating rating={tenant.rating} />
                <span className="text-[11px] text-muted">
                  tiap {tenant.slot_interval_minutes} mnt
                </span>
              </div>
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
      {visible.length === 0 && (
        <p className="py-12 text-center text-muted">Tidak ada tenant yang cocok dengan filter.</p>
      )}
    </div>
  );
}

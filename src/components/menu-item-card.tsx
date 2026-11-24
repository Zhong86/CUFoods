"use client";

import type { MenuItem, Tenant } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { FoodImage } from "./food-image";
import { useCart } from "./cart-provider";

export function MenuItemCard({ tenant, item }: { tenant: Tenant; item: MenuItem }) {
  const { add } = useCart();

  return (
    <article className="card flex gap-3 p-3 sm:flex-col sm:gap-0 sm:p-0 sm:overflow-hidden">
      <FoodImage
        src={item.image_url}
        name={item.name}
        className="size-24 shrink-0 rounded-xl sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-none"
      />
      <div className="flex min-w-0 flex-1 flex-col sm:p-3">
        <h3 className="font-semibold">{item.name}</h3>
        <p className="line-clamp-2 text-xs text-muted">{item.description}</p>
        <div className="mt-auto flex items-end justify-between pt-2">
          <span className="font-semibold text-brand-600">{formatPrice(item.price)}</span>
          <button
            type="button"
            disabled={!item.is_available}
            onClick={() => add(tenant, item)}
            className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:bg-zinc-300"
          >
            {item.is_available ? "Add to Cart" : "Sold out"}
          </button>
        </div>
      </div>
    </article>
  );
}

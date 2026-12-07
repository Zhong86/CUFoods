"use client";

import type { MenuItem, Tenant } from "@/lib/types";
import { isPoItem, poIsListed } from "@/lib/pre-order";
import { useNowMinutes } from "@/lib/use-now";
import { poLeft, usePoSold } from "@/lib/use-po-sold";
import { MenuItemCard } from "./menu-item-card";

const GRID = "grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3";

/** A shop's menu: its pre-orders (until their pickup date has passed), then the regular menu. */
export function ShopMenu({ tenant, menu }: { tenant: Tenant; menu: MenuItem[] }) {
  // the page is pre-rendered: which pre-orders are still listed is decided in the browser
  const now = useNowMinutes();
  const poItems = menu.filter((m) => isPoItem(m) && now !== null && poIsListed(m));
  const regular = menu.filter((m) => !isPoItem(m));
  const sold = usePoSold(tenant.id, poItems.length > 0);

  if (now !== null && poItems.length === 0 && regular.length === 0) {
    return (
      <p className="card p-6 text-center text-sm text-muted">Toko ini belum menambahkan menu.</p>
    );
  }

  return (
    <>
      {poItems.length > 0 && (
        <section className="space-y-2">
          <div>
            <h2 className="font-semibold">Pre-order</h2>
            <p className="text-xs text-muted">
              Pesan dalam rentang waktunya, bayar dulu, lalu ambil di tanggalnya.
            </p>
          </div>
          <div className={GRID}>
            {poItems.map((item) => (
              <MenuItemCard key={item.id} tenant={tenant} item={item} left={poLeft(item, sold)} />
            ))}
          </div>
        </section>
      )}
      {regular.length > 0 && (
        <section className="space-y-2">
          {poItems.length > 0 && <h2 className="font-semibold">Menu</h2>}
          <div className={GRID}>
            {regular.map((item) => (
              <MenuItemCard key={item.id} tenant={tenant} item={item} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

"use client";

import { useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { isSupabaseConfigured } from "./supabase/config";

const REFRESH_MS = 30_000;

/**
 * Portions sold of each of a shop's PO items (for their current pickup date), keyed by
 * menu item id, polled like the slot counts. place_order re-checks the stock, so a
 * slightly stale number is safe. null until loaded.
 */
export function usePoSold(tenantId: string, enabled: boolean): Record<string, number> | null {
  const [sold, setSold] = useState<Record<string, number> | null>(isSupabaseConfigured ? null : {});

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured) return;
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const { data } = await supabase.rpc("po_sold", { p_tenant_id: tenantId });
      if (cancelled) return;
      const rows = Array.isArray(data) ? (data as { menu_item_id: string; sold: number }[]) : [];
      setSold(Object.fromEntries(rows.map((r) => [r.menu_item_id, r.sold])));
    }

    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [tenantId, enabled]);

  return sold;
}

/** Portions left of a PO item, null when it has no limit or the count is loading. */
export function poLeft(
  item: { id: string; po_stock: number | null },
  sold: Record<string, number> | null,
): number | null {
  if (item.po_stock === null || sold === null) return null;
  return Math.max(item.po_stock - (sold[item.id] ?? 0), 0);
}

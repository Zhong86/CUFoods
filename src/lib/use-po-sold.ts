"use client";

import { useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { isSupabaseConfigured } from "./supabase/config";

const REFRESH_MS = 30_000;

/**
 * Portions sold in a shop's current PO, polled like the slot counts. place_order
 * re-checks the stock, so a slightly stale number is safe. null until loaded.
 */
export function usePoSold(tenantId: string, enabled: boolean): number | null {
  const [sold, setSold] = useState<number | null>(isSupabaseConfigured ? null : 0);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured) return;
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const { data } = await supabase.rpc("po_sold", { p_tenant_id: tenantId });
      if (!cancelled) setSold(typeof data === "number" ? data : 0);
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

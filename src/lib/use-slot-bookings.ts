"use client";

import { useEffect, useState } from "react";
import { createClient } from "./supabase/client";
import { isSupabaseConfigured } from "./supabase/config";
import { minutesInJakarta } from "./scheduling";

const REFRESH_MS = 30_000;

/**
 * Today's order count per slot (keyed by minute-of-day), polled so the picker stays
 * close to live. place_order re-checks the quota, so a slightly stale count is safe.
 */
export function useSlotBookings(tenantId: string) {
  const [bookings, setBookings] = useState<Record<number, number>>({});
  const [loaded, setLoaded] = useState(!isSupabaseConfigured);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    const supabase = createClient();

    async function load() {
      const { data } = await supabase.rpc("slot_bookings", { p_tenant_id: tenantId });
      if (cancelled) return;
      const counts: Record<number, number> = {};
      for (const row of (data ?? []) as { slot_at: string; booked: number }[]) {
        counts[minutesInJakarta(new Date(row.slot_at))] = row.booked;
      }
      setBookings(counts);
      setLoaded(true);
    }

    load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [tenantId, version]);

  return { bookings, loaded, refresh: () => setVersion((v) => v + 1) };
}

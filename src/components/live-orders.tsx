"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Subscribes to order changes (Supabase Realtime, filtered and RLS-checked) and
 * re-renders the page's server data when one arrives. Renders nothing.
 *   filter: e.g. "tenant_id=eq.<uuid>" or "student_id=eq.<uuid>"
 */
export function LiveOrders({ filter }: { filter: string }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`orders:${filter}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter }, () => {
        // several orders can change at once; refresh once
        clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 300);
      })
      .subscribe();

    return () => {
      clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [filter, router]);

  return null;
}

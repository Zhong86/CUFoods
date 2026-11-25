"use client";

import clsx from "clsx";
import type { Tenant } from "@/lib/types";
import { openStatus } from "@/lib/open-status";
import { useNowMinutes, useWeekday } from "@/lib/use-now";

/** "Buka · slot berikutnya 12.30" / "Tutup · buka besok 08.00" (needs the client clock). */
export function OpenBadge({
  tenant,
  className,
}: {
  tenant: Parameters<typeof openStatus>[0] & Pick<Tenant, "id">;
  className?: string;
}) {
  const now = useNowMinutes();
  const weekday = useWeekday();
  if (now === null || weekday === null) {
    return <span className={clsx("inline-block h-4 w-32 animate-pulse rounded bg-current/10", className)} />;
  }
  const status = openStatus(tenant, now, weekday);
  return (
    <span className={clsx("inline-flex items-center gap-1.5", className)}>
      <span className={clsx("size-2 shrink-0 rounded-full", status.open ? "bg-green-500" : "bg-red-500")} />
      {status.label}
    </span>
  );
}

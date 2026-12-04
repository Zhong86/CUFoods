"use client";

import clsx from "clsx";
import { CalendarClock } from "lucide-react";
import type { Tenant } from "@/lib/types";
import { formatPoCloses, formatPoPickup, isPreOrder, poIsOpen } from "@/lib/pre-order";
import { useNowMinutes } from "@/lib/use-now";
import { usePoSold } from "@/lib/use-po-sold";

/** On the shop page: the pre-order with live stock, or nothing for a cycle shop. */
export function ShopPreOrder({ tenant }: { tenant: Tenant }) {
  const preOrder = isPreOrder(tenant);
  const sold = usePoSold(tenant.id, preOrder);
  return preOrder ? <PreOrderInfo tenant={tenant} sold={sold} /> : null;
}

/** A shop's pre-order: when to collect, until when to order, and the stock left. */
export function PreOrderInfo({
  tenant,
  sold,
  className,
}: {
  tenant: Tenant;
  /** portions sold so far, null while loading */
  sold: number | null;
  className?: string;
}) {
  // the shop page is pre-rendered: whether the PO is still open is decided in the browser
  const now = useNowMinutes();
  if (now === null)
    return <div className={clsx("h-20 animate-pulse rounded-xl bg-brand-50", className)} />;
  const open = poIsOpen(tenant);
  const left = sold === null ? null : Math.max((tenant.po_stock ?? 0) - sold, 0);
  const closed = !open || left === 0;

  return (
    <div
      className={clsx(
        "flex gap-3 rounded-xl p-3 text-sm",
        closed ? "bg-zinc-100 text-zinc-700" : "bg-brand-50",
        className,
      )}
    >
      <CalendarClock className="mt-0.5 size-5 shrink-0 text-brand-600" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          Pre-order · {!open ? "ditutup" : left === 0 ? "stok habis" : "dibuka"}
        </p>
        <p>
          Ambil <b>{formatPoPickup(tenant)} WIB</b>
        </p>
        {open && <p className="text-xs text-muted">Pesan sebelum {formatPoCloses(tenant)}</p>}
      </div>
      {open && (
        <p className="text-right">
          {left === null ? (
            <span className="inline-block h-4 w-10 animate-pulse rounded bg-current/10" />
          ) : (
            <>
              <span className="block text-lg leading-tight font-bold tabular-nums">{left}</span>
              <span className="text-[11px] text-muted">porsi tersisa</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}

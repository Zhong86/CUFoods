"use client";

import clsx from "clsx";
import { CalendarClock } from "lucide-react";
import type { MenuItem, Tenant } from "@/lib/types";
import { formatPoMoment, formatPoPickup, poPhase } from "@/lib/pre-order";
import { useNowMinutes } from "@/lib/use-now";
import { poLeft } from "@/lib/use-po-sold";
import type { CartLine } from "./cart-provider";

type PoShop = Pick<Tenant, "open_time" | "close_time">;

/** Under a PO menu item: when to collect, the ordering window, and the stock left. */
export function PoItemInfo({
  shop,
  item,
  left,
}: {
  shop: PoShop;
  item: MenuItem;
  /** portions left, null without a limit or while loading */
  left: number | null;
}) {
  // the shop page is pre-rendered: the window is checked in the browser
  const now = useNowMinutes();
  if (now === null) return <div className="mt-1 h-8 animate-pulse rounded bg-brand-50" />;
  const phase = poPhase(item);

  return (
    <div className="mt-1 space-y-0.5 text-[11px] leading-tight">
      <p className="flex items-center gap-1 font-semibold text-brand-700">
        <CalendarClock className="size-3.5" /> PO · ambil{" "}
        {formatPoPickup(item.po_pickup_date!, shop)}
      </p>
      <p className={clsx(phase === "closed" ? "text-red-600" : "text-muted")}>
        {phase === "upcoming"
          ? `Dibuka ${formatPoMoment(item.po_opens_at!)}`
          : phase === "open"
            ? `Pesan sebelum ${formatPoMoment(item.po_closes_at!)}`
            : "Pre-order sudah ditutup"}
        {phase !== "closed" && left !== null && ` · sisa ${left}`}
      </p>
    </div>
  );
}

/** What still keeps a PO cart from being ordered, or null when it can be. */
export function poBlocker(lines: CartLine[], sold: Record<string, number> | null): string | null {
  for (const { item, quantity } of lines) {
    const phase = poPhase(item);
    if (phase === "upcoming") return "Pre-order belum dibuka";
    if (phase === "closed") return "Pre-order ditutup";
    const left = poLeft(item, sold);
    if (left === 0) return `${item.name} habis`;
    if (left !== null && quantity > left) return `Stok ${item.name} tinggal ${left}`;
  }
  return null;
}

/** At checkout, in place of the slot picker: when the pre-order is collected and paid. */
export function PoCheckoutInfo({
  shop,
  lines,
  className,
}: {
  shop: PoShop;
  lines: CartLine[];
  className?: string;
}) {
  const now = useNowMinutes();
  if (now === null || lines.length === 0)
    return <div className={clsx("h-20 animate-pulse rounded-xl bg-brand-50", className)} />;
  // every line has the same pickup date; the earliest closing is the one that counts
  const closes = lines
    .map((l) => l.item.po_closes_at!)
    .reduce((a, b) => (new Date(a) < new Date(b) ? a : b));

  return (
    <div className={clsx("flex gap-3 rounded-xl bg-brand-50 p-3 text-sm", className)}>
      <CalendarClock className="mt-0.5 size-5 shrink-0 text-brand-600" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Pre-order</p>
        <p>
          Diambil <b>{formatPoPickup(lines[0].item.po_pickup_date!, shop)} WIB</b>
        </p>
        <p className="text-xs text-muted">
          Pesan sebelum {formatPoMoment(closes)}. Bayar dulu, lalu tenant menerima pesananmu.
        </p>
      </div>
    </div>
  );
}

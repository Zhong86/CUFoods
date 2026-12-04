// Pre-order (PO) mode: a limited stock collected on one date (see *_pre_orders.sql).
import type { Tenant } from "./types";
import { TIME_ZONE } from "./scheduling";

type PoShop = Pick<
  Tenant,
  "order_mode" | "po_date" | "open_time" | "close_time" | "lead_time_minutes"
>;

export function isPreOrder(shop: Pick<Tenant, "order_mode" | "po_date">): boolean {
  return shop.order_mode === "po" && shop.po_date !== null;
}

/** When PO orders are collected: po_date at open_time, WIB. Every PO order has this slot. */
export function poPickupAt(shop: Pick<Tenant, "po_date" | "open_time">): Date {
  return new Date(`${shop.po_date}T${shop.open_time}:00+07:00`);
}

/** Ordering closes lead_time_minutes before pickup (place_order checks the same). */
export function poClosesAt(shop: PoShop): Date {
  return new Date(poPickupAt(shop).getTime() - shop.lead_time_minutes * 60_000);
}

export function poIsOpen(shop: PoShop, now = new Date()): boolean {
  return isPreOrder(shop) && now < poClosesAt(shop);
}

const dayFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "short",
});
const closeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** "Jumat, 12 Des" */
export function formatPoDay(shop: Pick<Tenant, "po_date" | "open_time">): string {
  return dayFormat.format(poPickupAt(shop));
}

/** "Jumat, 12 Des · 10.00–14.00" */
export function formatPoPickup(shop: Pick<Tenant, "po_date" | "open_time" | "close_time">): string {
  const dot = (t: string) => t.replace(":", ".");
  return `${formatPoDay(shop)} · ${dot(shop.open_time)}–${dot(shop.close_time)}`;
}

/** "Kam, 11 Des 22.00" */
export function formatPoCloses(shop: PoShop): string {
  return closeFormat.format(poClosesAt(shop));
}

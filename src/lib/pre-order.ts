// Pre-order (PO) menu items: ordered within a window, collected on one date, paid before
// the shop accepts (see *_po_menu_items.sql).
import type { MenuItem, Tenant } from "./types";
import { TIME_ZONE, todayInJakarta } from "./scheduling";

type PoItem = Pick<MenuItem, "menu_type" | "po_opens_at" | "po_closes_at" | "po_pickup_date">;
type PoShop = Pick<Tenant, "open_time" | "close_time">;

export function isPoItem(item: Pick<MenuItem, "menu_type">): boolean {
  return item.menu_type === "po";
}

/**
 * Items that can share one order: all regular, or PO items with the same pickup date.
 * Old saved carts may lack menu_type: those items are regular.
 */
export function orderKind(item: Pick<MenuItem, "menu_type" | "po_pickup_date">): string {
  return item.menu_type === "po" ? `po:${item.po_pickup_date}` : "regular";
}

/** When a PO order is collected: the pickup date at open_time, WIB (place_order sets the same). */
export function poPickupAt(pickupDate: string, shop: Pick<Tenant, "open_time">): Date {
  return new Date(`${pickupDate}T${shop.open_time}:00+07:00`);
}

export type PoPhase = "upcoming" | "open" | "closed";

export function poPhase(item: PoItem, now = new Date()): PoPhase {
  if (now < new Date(item.po_opens_at!)) return "upcoming";
  if (now < new Date(item.po_closes_at!)) return "open";
  return "closed";
}

/** A PO item stays on the shop page until its pickup date has passed. */
export function poIsListed(item: PoItem, now = new Date()): boolean {
  return item.po_pickup_date !== null && item.po_pickup_date >= todayInJakarta(now);
}

/** "2026-12-12T10:00" (WIB) for <input type="datetime-local">, or "" */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** <input type="datetime-local"> value, read as WIB -> ISO, or null when malformed */
export function fromLocalInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const at = new Date(`${value}:00+07:00`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

const dayFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "short",
});
const momentFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** "Jumat, 12 Des" */
export function formatPoDay(pickupDate: string, shop: Pick<Tenant, "open_time">): string {
  return dayFormat.format(poPickupAt(pickupDate, shop));
}

/** "Jumat, 12 Des · 10.00–14.00" */
export function formatPoPickup(pickupDate: string, shop: PoShop): string {
  const dot = (t: string) => t.replace(":", ".");
  return `${formatPoDay(pickupDate, shop)} · ${dot(shop.open_time)}–${dot(shop.close_time)}`;
}

/** "Kam, 11 Des 22.00" */
export function formatPoMoment(iso: string): string {
  return momentFormat.format(new Date(iso));
}

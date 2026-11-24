import type { Fulfillment, Tenant } from "./types";

// All tenants operate on campus, so every slot is computed in WIB.
export const TIME_ZONE = "Asia/Jakarta";

export const FULFILLMENT_OPTIONS: { value: Fulfillment; label: string }[] = [
  { value: "pickup", label: "Pickup" },
  { value: "delivery", label: "Delivery" },
  { value: "dine_in", label: "Dine-in" },
];

export function offeredFulfillments(
  tenant: Pick<Tenant, "offers_dine_in" | "offers_pickup" | "offers_delivery">,
): Fulfillment[] {
  return FULFILLMENT_OPTIONS.map((o) => o.value).filter((value) => {
    if (value === "dine_in") return tenant.offers_dine_in;
    if (value === "pickup") return tenant.offers_pickup;
    return tenant.offers_delivery;
  });
}

/** "14:30" -> 870 */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** 870 -> "14.30" (Indonesian notation) */
export function formatSlot(minutes: number): string {
  const h = Math.floor(minutes / 60).toString().padStart(2, "0");
  const m = (minutes % 60).toString().padStart(2, "0");
  return `${h}.${m}`;
}

/** Minutes since midnight in WIB for the given instant. */
export function minutesInJakarta(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return get("hour") * 60 + get("minute");
}

/**
 * Every slot of the tenant's day: open_time, open_time + interval, ...
 * up to (but not including) close_time.
 */
export function dailySlots(
  tenant: Pick<Tenant, "open_time" | "close_time" | "slot_interval_minutes">,
): number[] {
  const open = timeToMinutes(tenant.open_time);
  const close = timeToMinutes(tenant.close_time);
  const slots: number[] = [];
  for (let t = open; t < close; t += tenant.slot_interval_minutes) slots.push(t);
  return slots;
}

export interface SlotAvailability {
  minutes: number;
  label: string;
  booked: number;
  remaining: number;
  status: "open" | "full" | "past";
}

/**
 * Same-day booking rules (enforced again in the `place_order` SQL function):
 * a slot is bookable when it starts at least `lead_time_minutes` from now
 * and holds fewer than `slot_quota` orders.
 */
export function slotAvailability(
  tenant: Pick<
    Tenant,
    "open_time" | "close_time" | "slot_interval_minutes" | "slot_quota" | "lead_time_minutes"
  >,
  nowMinutes: number,
  bookedBySlot: Record<number, number>,
): SlotAvailability[] {
  return dailySlots(tenant).map((minutes) => {
    const booked = bookedBySlot[minutes] ?? 0;
    const remaining = Math.max(tenant.slot_quota - booked, 0);
    const status =
      minutes < nowMinutes + tenant.lead_time_minutes ? "past" : remaining === 0 ? "full" : "open";
    return { minutes, label: formatSlot(minutes), booked, remaining, status };
  });
}

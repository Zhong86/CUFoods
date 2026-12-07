import type { Fulfillment, Tenant } from "./types";

// All tenants operate on campus, so every slot is computed in WIB.
export const TIME_ZONE = "Asia/Jakarta";

export const FULFILLMENT_OPTIONS: { value: Fulfillment; label: string }[] = [
  { value: "pickup", label: "Ambil sendiri" },
  { value: "delivery", label: "Diantar" },
  { value: "dine_in", label: "Makan di tempat" },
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

/** The delivery fee for an order of this many portions (place_order computes the same). */
export function deliveryFeeFor(
  tenant: Pick<Tenant, "delivery_fee" | "free_delivery_min_items">,
  portions: number,
): number {
  const free = tenant.free_delivery_min_items > 0 && portions >= tenant.free_delivery_min_items;
  return free ? 0 : tenant.delivery_fee;
}

/** Minutes between choosable times when the shop has no order cycle. */
export const FREE_TIME_STEP = 5;

/**
 * Without an order cycle: the earliest time a student can pick today (at least the prep
 * time from now, rounded up to FREE_TIME_STEP), or null when it's past closing.
 */
export function earliestFreeTime(
  tenant: Pick<Tenant, "open_time" | "close_time" | "lead_time_minutes">,
  nowMinutes: number,
): number | null {
  const ready = Math.ceil((nowMinutes + tenant.lead_time_minutes) / FREE_TIME_STEP) * FREE_TIME_STEP;
  const earliest = Math.max(timeToMinutes(tenant.open_time), ready);
  return earliest < timeToMinutes(tenant.close_time) ? earliest : null;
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

/** Per-slot quota overrides, keyed by minute-of-day (the slot_quotas table). */
export type SlotQuotas = Record<number, number>;

export interface SlotAvailability {
  minutes: number;
  label: string;
  quota: number;
  /** true when this slot has its own quota instead of the shop default */
  custom: boolean;
  booked: number;
  remaining: number;
  status: "open" | "full" | "closed" | "past";
}

/**
 * Same-day booking rules (enforced again in the `place_order` SQL function):
 * a slot is bookable when it starts at least `lead_time_minutes` from now
 * and holds fewer orders than its quota (its own, else the shop's `slot_quota`).
 */
export function slotAvailability(
  tenant: Pick<
    Tenant,
    "open_time" | "close_time" | "slot_interval_minutes" | "slot_quota" | "lead_time_minutes"
  >,
  nowMinutes: number,
  bookedBySlot: Record<number, number>,
  quotas: SlotQuotas = {},
): SlotAvailability[] {
  return dailySlots(tenant).map((minutes) => {
    const custom = minutes in quotas;
    const quota = custom ? quotas[minutes] : tenant.slot_quota;
    const booked = bookedBySlot[minutes] ?? 0;
    const remaining = Math.max(quota - booked, 0);
    const status =
      minutes < nowMinutes + tenant.lead_time_minutes
        ? "past"
        : quota === 0
          ? "closed"
          : remaining === 0
            ? "full"
            : "open";
    return { minutes, label: formatSlot(minutes), quota, custom, booked, remaining, status };
  });
}

/** Rows from slot_quotas ("12:00:00") -> SlotQuotas. */
export function toSlotQuotas(rows: { slot_time: string; quota: number }[] | null): SlotQuotas {
  const quotas: SlotQuotas = {};
  for (const row of rows ?? []) quotas[timeToMinutes(row.slot_time)] = row.quota;
  return quotas;
}

/** Today's date in WIB as "YYYY-MM-DD". */
export function todayInJakarta(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

/** Today's slot as an ISO timestamp with the WIB offset, e.g. "2026-11-24T12:30:00+07:00". */
export function slotToIso(minutes: number, date = new Date()): string {
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0");
  const mm = String(minutes % 60).padStart(2, "0");
  return `${todayInJakarta(date)}T${hh}:${mm}:00+07:00`;
}

/** Indonesian weekday names, 0 = Sunday … 6 = Saturday (same numbering as the DB). */
export const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

/** Day of the week in WIB for the given instant, 0 = Sunday. */
export function weekdayInJakarta(date = new Date()): number {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "short" }).format(date);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);
}

/** The next day (from `weekday`, inclusive) the shop is open, or null if it never is. */
export function nextOpenWeekday(closed: number[], weekday: number): number | null {
  for (let i = 0; i < 7; i++) {
    const day = (weekday + i) % 7;
    if (!closed.includes(day)) return day;
  }
  return null;
}

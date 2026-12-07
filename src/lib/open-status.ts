import type { Tenant } from "./types";
import {
  WEEKDAYS,
  dailySlots,
  earliestFreeTime,
  formatSlot,
  nextOpenWeekday,
  timeToMinutes,
} from "./scheduling";

export interface OpenStatus {
  /** students can book a slot later today */
  open: boolean;
  label: string;
}

type ShopHours = Pick<
  Tenant,
  | "open_time"
  | "close_time"
  | "uses_slots"
  | "slot_interval_minutes"
  | "lead_time_minutes"
  | "closed_weekdays"
>;

const dot = (t: string) => t.replace(":", ".");

/**
 * What a buyer wants to know before opening a shop: can I still order today, and for
 * when? (Time-based only; slots that are full show up on the shop page.)
 */
export function openStatus(shop: ShopHours, nowMinutes: number, weekday: number): OpenStatus {
  const reopen = (fromTomorrow: boolean) => {
    const day = nextOpenWeekday(shop.closed_weekdays, (weekday + (fromTomorrow ? 1 : 0)) % 7);
    if (day === null) return "Tutup";
    const when = day === (weekday + 1) % 7 ? "besok" : WEEKDAYS[day];
    return `buka ${when} ${dot(shop.open_time)}`;
  };

  if (shop.closed_weekdays.includes(weekday)) {
    return { open: false, label: `Libur hari ini · ${reopen(true)}` };
  }
  // without an order cycle: the earliest time a student can choose
  const next = shop.uses_slots
    ? dailySlots(shop).find((m) => m >= nowMinutes + shop.lead_time_minutes)
    : (earliestFreeTime(shop, nowMinutes) ?? undefined);
  if (next === undefined) return { open: false, label: `Tutup · ${reopen(true)}` };
  return {
    open: true,
    label:
      nowMinutes < timeToMinutes(shop.open_time)
        ? `Buka pukul ${dot(shop.open_time)} · pesan sekarang untuk ${formatSlot(next)}`
        : shop.uses_slots
          ? `Buka · slot berikutnya ${formatSlot(next)}`
          : `Buka · bisa untuk ${formatSlot(next)}`,
  };
}

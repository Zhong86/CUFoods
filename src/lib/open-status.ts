import type { Tenant } from "./types";
import { WEEKDAYS, dailySlots, formatSlot, nextOpenWeekday } from "./scheduling";
import { formatPoDay, isPreOrder, poIsOpen } from "./pre-order";

export interface OpenStatus {
  /** students can book a slot later today */
  open: boolean;
  label: string;
}

type ShopHours = Pick<
  Tenant,
  | "open_time"
  | "close_time"
  | "slot_interval_minutes"
  | "lead_time_minutes"
  | "closed_weekdays"
  | "order_mode"
  | "po_date"
>;

const dot = (t: string) => t.replace(":", ".");

/**
 * What a buyer wants to know before opening a shop: can I still order today, and for
 * when? (Time-based only; slots that are full show up on the shop page.)
 */
export function openStatus(shop: ShopHours, nowMinutes: number, weekday: number): OpenStatus {
  // a pre-order is open until shortly before its pickup date (sold out shows on the shop page)
  if (isPreOrder(shop)) {
    return poIsOpen(shop)
      ? { open: true, label: `Pre-order · ambil ${formatPoDay(shop)}` }
      : { open: false, label: "Pre-order ditutup" };
  }

  const reopen = (fromTomorrow: boolean) => {
    const day = nextOpenWeekday(shop.closed_weekdays, (weekday + (fromTomorrow ? 1 : 0)) % 7);
    if (day === null) return "Tutup";
    const when = day === (weekday + 1) % 7 ? "besok" : WEEKDAYS[day];
    return `buka ${when} ${dot(shop.open_time)}`;
  };

  if (shop.closed_weekdays.includes(weekday)) {
    return { open: false, label: `Libur hari ini · ${reopen(true)}` };
  }
  const next = dailySlots(shop).find((m) => m >= nowMinutes + shop.lead_time_minutes);
  if (next === undefined) return { open: false, label: `Tutup · ${reopen(true)}` };
  return {
    open: true,
    label:
      nowMinutes < dailySlots(shop)[0]
        ? `Buka pukul ${dot(shop.open_time)} · pesan sekarang untuk ${formatSlot(next)}`
        : `Buka · slot berikutnya ${formatSlot(next)}`,
  };
}

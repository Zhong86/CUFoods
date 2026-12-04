"use client";

import clsx from "clsx";
import { Bike, Footprints, UtensilsCrossed } from "lucide-react";
import type { Fulfillment, Tenant } from "@/lib/types";
import {
  FULFILLMENT_OPTIONS,
  offeredFulfillments,
  nextOpenWeekday,
  slotAvailability,
  WEEKDAYS,
  type SlotQuotas,
} from "@/lib/scheduling";
import { formatPrice } from "@/lib/format";
import { isPreOrder } from "@/lib/pre-order";
import { useNowMinutes, useWeekday } from "@/lib/use-now";
import { useSlotBookings } from "@/lib/use-slot-bookings";
import { useCart } from "./cart-provider";
import { PreOrderInfo } from "./pre-order-info";

const ICONS: Record<Fulfillment, typeof Bike> = {
  pickup: Footprints,
  delivery: Bike,
  dine_in: UtensilsCrossed,
};

/** The chosen order type, or the only one the shop offers. */
export function effectiveFulfillment(
  tenant: Tenant,
  chosen: Fulfillment | null,
): Fulfillment | null {
  const offered = offeredFulfillments(tenant);
  if (chosen && offered.includes(chosen)) return chosen;
  return offered.length === 1 ? offered[0] : null;
}

/**
 * Order type (pickup / delivery / dine-in) and today's time slot, saved on the cart.
 * A pre-order has no slot to pick: `poSold` (portions sold) is shown instead.
 */
export function OrderOptions({ tenant, poSold }: { tenant: Tenant; poSold: number | null }) {
  const cart = useCart();
  const { bookings, quotas, loaded } = useSlotBookings(tenant.id);
  const offered = offeredFulfillments(tenant);
  const fulfillment = effectiveFulfillment(tenant, cart.fulfillment);
  // options the shop doesn't offer are left out
  const shown = FULFILLMENT_OPTIONS.filter((o) => offered.includes(o.value));

  return (
    <div>
      <p className="mb-2 text-sm text-muted">Pilihan pesanan</p>
      <div className="grid gap-2">
        {shown.map(({ value, label }) => {
          const Icon = ICONS[value];
          return (
            <button
              key={value}
              type="button"
              onClick={() => cart.setFulfillment(tenant, value)}
              className={clsx(
                "flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition",
                fulfillment === value
                  ? "border-brand-500 bg-brand-500 text-white"
                  : "border-brand-200 hover:border-brand-500",
              )}
            >
              <Icon className="size-4" />
              {label}
              {value === "delivery" && (
                <span className="text-xs opacity-80">+{formatPrice(tenant.delivery_fee)}</span>
              )}
            </button>
          );
        })}
      </div>

      {isPreOrder(tenant) ? (
        <PreOrderInfo tenant={tenant} sold={poSold} className="mt-4" />
      ) : (
        <SlotPicker
          tenant={tenant}
          bookings={bookings}
          quotas={quotas}
          loaded={loaded}
          selected={cart.slotMinutes}
          onSelect={(m) => cart.setSlot(tenant, m)}
        />
      )}
    </div>
  );
}

function SlotPicker({
  tenant,
  bookings,
  quotas,
  loaded,
  selected,
  onSelect,
}: {
  tenant: Tenant;
  bookings: Record<number, number>;
  quotas: SlotQuotas;
  loaded: boolean;
  selected: number | null;
  onSelect: (minutes: number | null) => void;
}) {
  const now = useNowMinutes();
  const today = useWeekday();

  if (now === null || today === null || !loaded) {
    return <div className="mt-4 h-24 animate-pulse rounded-xl bg-brand-50" />;
  }

  if (tenant.closed_weekdays.includes(today)) {
    const reopens = nextOpenWeekday(tenant.closed_weekdays, today);
    return (
      <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">
        {tenant.name} libur hari ini ({WEEKDAYS[today]}).
        {reopens !== null && ` Buka lagi hari ${WEEKDAYS[reopens]} pukul ${tenant.open_time.replace(":", ".")}.`}
      </p>
    );
  }

  const slots = slotAvailability(tenant, now, bookings, quotas).filter((s) => s.status !== "past");

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-sm text-muted">Pilih jam (hari ini)</p>
        <p className="text-xs text-muted">
          Tiap {tenant.slot_interval_minutes} menit · {tenant.open_time}–{tenant.close_time}
        </p>
      </div>
      {slots.length === 0 ? (
        <p className="rounded-xl bg-brand-50 p-3 text-sm">
          Slot hari ini sudah habis. {tenant.name} buka pukul {tenant.open_time.replace(":", ".")}.
        </p>
      ) : (
        <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 lg:grid-cols-3">
          {slots.map((s) => {
            const full = s.status === "full" || s.status === "closed";
            const active = selected === s.minutes;
            return (
              <button
                key={s.minutes}
                type="button"
                disabled={full}
                onClick={() => onSelect(active ? null : s.minutes)}
                className={clsx(
                  "rounded-lg border px-2 py-1.5 text-center transition",
                  active
                    ? "border-brand-500 bg-brand-500 text-white"
                    : full
                      ? "cursor-not-allowed border-line bg-zinc-50 text-zinc-400"
                      : "border-line hover:border-brand-500",
                )}
              >
                <span className="block text-sm font-semibold tabular-nums">{s.label}</span>
                <span className="block text-[11px]">
                  {s.status === "closed" ? "Tutup" : full ? "Penuh" : `sisa ${s.remaining}`}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}


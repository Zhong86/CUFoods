"use client";

import clsx from "clsx";
import { Bike, Footprints, UtensilsCrossed } from "lucide-react";
import type { Fulfillment, Tenant } from "@/lib/types";
import {
  FREE_TIME_STEP,
  FULFILLMENT_OPTIONS,
  deliveryFeeFor,
  earliestFreeTime,
  formatSlot,
  offeredFulfillments,
  timeToMinutes,
  nextOpenWeekday,
  slotAvailability,
  WEEKDAYS,
  type SlotQuotas,
} from "@/lib/scheduling";
import { formatPrice } from "@/lib/format";
import { isPoItem } from "@/lib/pre-order";
import { useNowMinutes, useWeekday } from "@/lib/use-now";
import { useSlotBookings } from "@/lib/use-slot-bookings";
import { useCart } from "./cart-provider";
import { PoCheckoutInfo } from "./pre-order-info";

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
 * A pre-order has no slot to pick: its pickup date is shown instead.
 */
export function OrderOptions({ tenant }: { tenant: Tenant }) {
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
            </button>
          );
        })}
      </div>
      {fulfillment === "delivery" && <DeliveryFee tenant={tenant} portions={cart.itemCount} />}

      {cart.lines.length > 0 && isPoItem(cart.lines[0].item) ? (
        <PoCheckoutInfo shop={tenant} lines={cart.lines} className="mt-4" />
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

  if (!tenant.uses_slots) {
    return <FreeTimePicker tenant={tenant} now={now} selected={selected} onSelect={onSelect} />;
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

/** Ongkos antar for this cart, and how far it is from free delivery. */
function DeliveryFee({ tenant, portions }: { tenant: Tenant; portions: number }) {
  const fee = deliveryFeeFor(tenant, portions);
  const freeFrom = tenant.free_delivery_min_items;
  return (
    <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm">
      Ongkos antar <b>{fee === 0 ? "gratis" : formatPrice(fee)}</b>
      {freeFrom > 0 && tenant.delivery_fee > 0 && (
        <span className="block text-xs text-muted">
          {fee === 0
            ? `Gratis ongkir untuk ${freeFrom} porsi atau lebih.`
            : `Gratis ongkir mulai ${freeFrom} porsi (kurang ${freeFrom - portions} lagi).`}
        </span>
      )}
    </p>
  );
}

/** A shop without an order cycle: any time today during opening hours, after the prep time. */
function FreeTimePicker({
  tenant,
  now,
  selected,
  onSelect,
}: {
  tenant: Tenant;
  now: number;
  selected: number | null;
  onSelect: (minutes: number | null) => void;
}) {
  const earliest = earliestFreeTime(tenant, now);
  if (earliest === null) {
    return (
      <p className="mt-4 rounded-xl bg-brand-50 p-3 text-sm">
        Pesanan hari ini sudah tutup. {tenant.name} buka pukul {tenant.open_time.replace(":", ".")}.
      </p>
    );
  }
  const close = timeToMinutes(tenant.close_time);
  const toInput = (m: number) => formatSlot(m).replace(".", ":");
  const tooEarly = selected !== null && selected < earliest;
  const tooLate = selected !== null && selected >= close;

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-baseline justify-between">
        <p className="text-sm text-muted">Pilih jam (hari ini)</p>
        <p className="text-xs text-muted">
          {tenant.open_time}–{tenant.close_time}
        </p>
      </div>
      <input
        type="time"
        step={FREE_TIME_STEP * 60}
        min={toInput(earliest)}
        max={toInput(close - 1)}
        value={selected === null ? "" : toInput(selected)}
        onChange={(e) => onSelect(e.target.value ? timeToMinutes(e.target.value) : null)}
        className="input text-center text-lg font-semibold tabular-nums"
      />
      <p className={clsx("mt-1 text-xs", tooEarly || tooLate ? "text-red-600" : "text-muted")}>
        {tooLate
          ? `Toko tutup pukul ${formatSlot(close)}.`
          : `Paling cepat pukul ${formatSlot(earliest)} (waktu persiapan ${tenant.lead_time_minutes} menit).`}
      </p>
    </div>
  );
}

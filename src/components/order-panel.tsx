"use client";

import Link from "next/link";
import clsx from "clsx";
import { Bike, Footprints, Minus, Plus, UtensilsCrossed } from "lucide-react";
import type { Fulfillment, Tenant } from "@/lib/types";
import {
  FULFILLMENT_OPTIONS,
  formatSlot,
  offeredFulfillments,
  nextOpenWeekday,
  slotAvailability,
  WEEKDAYS,
  type SlotQuotas,
} from "@/lib/scheduling";
import { formatPrice } from "@/lib/format";
import { useNowMinutes, useWeekday } from "@/lib/use-now";
import { useSlotBookings } from "@/lib/use-slot-bookings";
import { useCart } from "./cart-provider";

const ICONS: Record<Fulfillment, typeof Bike> = {
  pickup: Footprints,
  delivery: Bike,
  dine_in: UtensilsCrossed,
};

export function OrderPanel({ tenant, quotas }: { tenant: Tenant; quotas: SlotQuotas }) {
  const cart = useCart();
  const { bookings, loaded } = useSlotBookings(tenant.id);
  const isThisTenant = cart.tenant?.id === tenant.id;
  const offered = offeredFulfillments(tenant);
  const fulfillment =
    (isThisTenant ? cart.fulfillment : null) ?? (offered.length === 1 ? offered[0] : null);
  const slot = isThisTenant ? cart.slotMinutes : null;
  const lines = isThisTenant ? cart.lines : [];

  const ready = lines.length > 0 && fulfillment !== null && slot !== null;

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <h2 className="text-lg font-semibold">Detail Pesanan</h2>
        <p className="mt-3 mb-2 text-sm text-muted">Pilihan pesanan</p>
        <div className="grid gap-2">
          {FULFILLMENT_OPTIONS.map(({ value, label }) => {
            const Icon = ICONS[value];
            const available = offered.includes(value);
            return (
              <button
                key={value}
                type="button"
                disabled={!available}
                onClick={() => cart.setFulfillment(tenant, value)}
                className={clsx(
                  "flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition",
                  fulfillment === value
                    ? "border-brand-500 bg-brand-500 text-white"
                    : "border-brand-200 hover:border-brand-500",
                  !available && "cursor-not-allowed border-dashed opacity-40 hover:border-brand-200",
                )}
              >
                <Icon className="size-4" />
                {label}
                {!available && <span className="text-xs">(tidak tersedia)</span>}
                {value === "delivery" && available && (
                  <span className="text-xs opacity-80">+{formatPrice(tenant.delivery_fee)}</span>
                )}
              </button>
            );
          })}
        </div>

        <SlotPicker
          tenant={tenant}
          bookings={bookings}
          quotas={quotas}
          loaded={loaded}
          selected={slot}
          onSelect={(m) => cart.setSlot(tenant, m)}
        />
      </section>

      <section className="card p-4">
        <h2 className="text-lg font-semibold">Keranjang</h2>
        {lines.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            {cart.tenant && !isThisTenant
              ? `Keranjangmu berisi menu dari ${cart.tenant.name}. Menambah di sini akan memulai keranjang baru.`
              : "Belum ada menu."}
          </p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {lines.map((line) => (
              <li key={line.item.id} className="flex items-center gap-2">
                <span className="flex-1 truncate">{line.item.name}</span>
                <QtyButton
                  label="Kurangi satu"
                  onClick={() => cart.setQuantity(line.item.id, line.quantity - 1)}
                >
                  <Minus className="size-3" />
                </QtyButton>
                <span className="w-4 text-center tabular-nums">{line.quantity}</span>
                <QtyButton
                  label="Tambah satu"
                  onClick={() => cart.setQuantity(line.item.id, line.quantity + 1)}
                >
                  <Plus className="size-3" />
                </QtyButton>
                <span className="w-24 text-right tabular-nums">
                  {formatPrice(line.item.price * line.quantity)}
                </span>
              </li>
            ))}
          </ul>
        )}

        {lines.length > 0 && (
          <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
            <Row label="Subtotal" value={formatPrice(cart.subtotal)} />
            {cart.deliveryFee > 0 && <Row label="Ongkos antar" value={formatPrice(cart.deliveryFee)} />}
            <Row label="Total" value={formatPrice(cart.total)} bold />
          </dl>
        )}

        <Link
          href={ready ? "/checkout" : "#"}
          aria-disabled={!ready}
          className={clsx(
            "mt-4 flex items-center justify-between rounded-xl px-4 py-3 font-semibold text-white",
            ready ? "bg-brand-500 hover:bg-brand-600" : "pointer-events-none bg-brand-300",
          )}
        >
          <span>
            {ready
              ? "Lanjut ke Checkout"
              : lines.length === 0
                ? "Tambahkan menu dulu"
                : !fulfillment
                  ? "Pilih jenis pesanan"
                  : "Pilih jam"}
          </span>
          {lines.length > 0 && <span>{formatPrice(cart.total)}</span>}
        </Link>
        {ready && (
          <p className="mt-2 text-center text-xs text-muted">
            Siap tepat pukul {formatSlot(slot!)} WIB
          </p>
        )}
      </section>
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

function QtyButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-6 place-items-center rounded-full border border-line hover:border-brand-500"
    >
      {children}
    </button>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={clsx("flex justify-between", bold && "font-semibold")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

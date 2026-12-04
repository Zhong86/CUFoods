"use client";

import { useActionState, useState, useTransition } from "react";
import clsx from "clsx";
import { CalendarClock, Minus, Plus } from "lucide-react";
import type { Fulfillment, Tenant } from "@/lib/types";
import { slotAvailability, type SlotAvailability, type SlotQuotas } from "@/lib/scheduling";
import { formatPoCloses, formatPoPickup, poIsOpen } from "@/lib/pre-order";
import { pickSettings, type ShopSettings } from "@/lib/tenant-form";
import { useNowMinutes } from "@/lib/use-now";
import { useSubmitWithoutReset } from "@/lib/use-submit-without-reset";
import { setSlotQuota, updateShopSettings } from "@/app/dashboard/actions";
import { FormAlert, SubmitButton } from "./auth/form-ui";
import { SettingsFields } from "./tenant/shop-fields";

export function TenantSettings({
  initial,
  bookings,
  quotas,
  inUse,
  poSold,
}: {
  initial: Tenant;
  bookings: Record<number, number>;
  quotas: SlotQuotas;
  inUse: Record<Fulfillment, number>;
  /** portions sold in the saved pre-order */
  poSold: number;
}) {
  const [settings, setSettings] = useState<ShopSettings>(() => pickSettings(initial));
  const [state, action, pending] = useActionState(updateShopSettings, {});
  const submit = useSubmitWithoutReset(action);
  const now = useNowMinutes();

  // Changing the schedule moves the slots: bookings and per-slot quotas only apply to
  // the saved schedule, so per-slot editing waits until the new schedule is saved.
  const scheduleSaved =
    settings.slot_interval_minutes === initial.slot_interval_minutes &&
    settings.open_time === initial.open_time &&
    settings.close_time === initial.close_time;
  const slots = slotAvailability(
    { ...settings, lead_time_minutes: 0 },
    0,
    scheduleSaved ? bookings : {},
    scheduleSaved ? quotas : {},
  );
  const isUpcoming = (minutes: number) => now !== null && minutes >= now;

  // the default quota can't go below an upcoming slot that uses the default
  const minDefault = Math.max(
    1,
    ...slots.filter((s) => !s.custom && isUpcoming(s.minutes)).map((s) => s.booked),
  );

  // sold portions belong to the saved PO's pickup moment; a new date starts from zero
  const poSaved =
    initial.order_mode === "po" &&
    settings.po_date === initial.po_date &&
    settings.open_time === initial.open_time;

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <form onSubmit={submit} className="card space-y-5 p-5">
        <SettingsFields
          value={settings}
          onChange={setSettings}
          inUse={inUse}
          minQuota={scheduleSaved ? minDefault : 1}
          minStock={poSaved ? Math.max(1, poSold) : 1}
        />
        <FormAlert state={state} />
        <SubmitButton pending={pending}>Simpan pengaturan</SubmitButton>
      </form>

      {settings.order_mode === "po" ? (
        <PoSummary settings={settings} saved={poSaved} sold={poSaved ? poSold : 0} />
      ) : (
        <section className="card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Slot hari ini</h2>
            <p className="text-xs text-muted">
              {slots.length} slot · maks. {slots.reduce((n, s) => n + s.quota, 0)} pesanan/hari
            </p>
          </div>
          <p className="mt-1 text-xs text-muted">
            {scheduleSaved
              ? "Atur batas tiap jam dengan − / +. Berlaku setiap hari; batas tidak bisa di bawah pesanan yang sudah masuk."
              : "Simpan jadwal baru dulu untuk mengatur batas per slot."}
          </p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {slots.map((s) => (
              <SlotCard
                key={s.minutes}
                slot={s}
                upcoming={isUpcoming(s.minutes)}
                closedForOrders={now !== null && s.minutes < now + settings.lead_time_minutes}
                editable={scheduleSaved}
              />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PoSummary({
  settings,
  saved,
  sold,
}: {
  settings: ShopSettings;
  saved: boolean;
  sold: number;
}) {
  const stock = settings.po_stock ?? 0;
  const pct = stock ? Math.min(100, (sold / stock) * 100) : 0;
  const ready = settings.po_date !== null && stock > 0;

  return (
    <section className="card space-y-4 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <CalendarClock className="size-5 text-brand-600" /> Pre-order
      </h2>
      {!ready ? (
        <p className="text-sm text-muted">Isi total stok dan tanggal ambil, lalu simpan.</p>
      ) : (
        <>
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-semibold tabular-nums">
                {sold}/{stock} porsi terjual
              </span>
              <span className="text-xs text-muted">
                {sold >= stock ? "Habis" : `sisa ${stock - sold}`}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div
                className={clsx("h-full", pct >= 100 ? "bg-red-500" : "bg-brand-500")}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-surface p-3">
              <dt className="text-xs text-muted">Diambil</dt>
              <dd className="font-medium">{formatPoPickup(settings)}</dd>
            </div>
            <div className="rounded-xl bg-surface p-3">
              <dt className="text-xs text-muted">Pesanan ditutup</dt>
              <dd className="font-medium">
                {formatPoCloses(settings)}
                {saved && !poIsOpen(settings) && (
                  <span className="text-red-600"> · sudah tutup</span>
                )}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted">
            {saved
              ? "Pesanan PO muncul di Dasbor sejak masuk, dikelompokkan per tanggal ambil. Setelah semua selesai, ganti tanggal untuk membuka PO berikutnya."
              : "Simpan untuk membuka PO ini. Penjualan dihitung ulang dari nol untuk tanggal baru."}
          </p>
        </>
      )}
    </section>
  );
}

function SlotCard({
  slot,
  upcoming,
  closedForOrders,
  editable,
}: {
  slot: SlotAvailability;
  upcoming: boolean;
  closedForOrders: boolean;
  editable: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // bookings only constrain slots that haven't happened yet
  const floor = upcoming ? slot.booked : 0;
  const pct = slot.quota ? Math.min(100, (slot.booked / slot.quota) * 100) : 100;

  function save(quota: number | null) {
    setError(null);
    startTransition(async () => {
      const result = await setSlotQuota(slot.minutes, quota);
      if (result.error) setError(result.error);
    });
  }

  return (
    <li
      className={clsx(
        "rounded-xl border p-3",
        slot.custom ? "border-brand-300 bg-brand-50/40" : "border-line",
        closedForOrders && "opacity-60",
        pending && "animate-pulse",
      )}
    >
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold tabular-nums">{slot.label}</span>
        <span className="text-xs text-muted">
          {closedForOrders
            ? "Lewat"
            : slot.quota === 0
              ? "Ditutup"
              : slot.remaining === 0
                ? "Penuh"
                : `sisa ${slot.remaining}`}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
        <div
          className={clsx("h-full", pct >= 100 ? "bg-red-500" : "bg-brand-500")}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted tabular-nums">
          {slot.booked}/{slot.quota} pesanan
        </span>
        {editable && (
          <span className="flex items-center gap-1">
            <QuotaButton
              label="Kurangi batas"
              disabled={pending || slot.quota <= floor}
              onClick={() => save(slot.quota - 1)}
            >
              <Minus className="size-3" />
            </QuotaButton>
            <span className="w-6 text-center text-sm font-semibold tabular-nums">{slot.quota}</span>
            <QuotaButton
              label="Tambah batas"
              disabled={pending || slot.quota >= 500}
              onClick={() => save(slot.quota + 1)}
            >
              <Plus className="size-3" />
            </QuotaButton>
          </span>
        )}
      </div>
      {editable && slot.custom && (
        <button
          type="button"
          disabled={pending}
          onClick={() => save(null)}
          className="mt-1 text-[11px] text-brand-600 hover:underline"
        >
          Kembalikan ke default
        </button>
      )}
      {error && <p className="mt-1 text-[11px] text-red-600">{error}</p>}
    </li>
  );
}

function QuotaButton({
  label,
  ...props
}: { label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className="grid size-6 place-items-center rounded-full border border-line bg-white hover:border-brand-500 disabled:opacity-30"
    />
  );
}

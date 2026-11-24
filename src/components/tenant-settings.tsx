"use client";

import { useState } from "react";
import clsx from "clsx";
import type { Fulfillment, Tenant } from "@/lib/types";
import { FULFILLMENT_OPTIONS, offeredFulfillments, slotAvailability } from "@/lib/scheduling";
import { useNowMinutes } from "@/lib/use-now";

const INTERVALS = [10, 15, 20, 30, 45, 60];

const OFFER_KEY: Record<Fulfillment, "offers_dine_in" | "offers_pickup" | "offers_delivery"> = {
  dine_in: "offers_dine_in",
  pickup: "offers_pickup",
  delivery: "offers_delivery",
};

export function TenantSettings({
  initial,
  bookings,
}: {
  initial: Tenant;
  bookings: Record<number, number>;
}) {
  const [tenant, setTenant] = useState(initial);
  const [saved, setSaved] = useState(false);
  const now = useNowMinutes();
  const offered = offeredFulfillments(tenant);

  function update<K extends keyof Tenant>(key: K, value: Tenant[K]) {
    setSaved(false);
    setTenant((t) => ({ ...t, [key]: value }));
  }

  const hoursValid = tenant.open_time < tenant.close_time;
  // Changing the cycle invalidates existing bookings' alignment, so the preview uses
  // the mock counts only when the interval is unchanged.
  const previewBookings =
    tenant.slot_interval_minutes === initial.slot_interval_minutes &&
    tenant.open_time === initial.open_time
      ? bookings
      : {};
  const slots = slotAvailability({ ...tenant, lead_time_minutes: 0 }, 0, previewBookings);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <form
        className="card space-y-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          // TODO: supabase.from("tenants").update({...}).eq("id", tenant.id)
          setSaved(true);
        }}
      >
        <fieldset>
          <legend className="font-semibold">Order options</legend>
          <p className="mb-2 text-xs text-muted">Offer at least one.</p>
          <div className="grid gap-2">
            {FULFILLMENT_OPTIONS.map(({ value, label }) => {
              const checked = offered.includes(value);
              const isLast = checked && offered.length === 1;
              return (
                <label
                  key={value}
                  className={clsx(
                    "flex items-center justify-between rounded-xl border px-3 py-2 text-sm",
                    checked ? "border-brand-500 bg-brand-50" : "border-line",
                  )}
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-500"
                    checked={checked}
                    disabled={isLast}
                    title={isLast ? "At least one option is required" : undefined}
                    onChange={(e) => update(OFFER_KEY[value], e.target.checked)}
                  />
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="col-span-2 mb-2 font-semibold">Opening hours (WIB)</legend>
          <Field label="Opens">
            <input
              type="time"
              value={tenant.open_time}
              onChange={(e) => update("open_time", e.target.value)}
              className="input"
            />
          </Field>
          <Field label="Closes">
            <input
              type="time"
              value={tenant.close_time}
              onChange={(e) => update("close_time", e.target.value)}
              className="input"
            />
          </Field>
          {!hoursValid && (
            <p className="col-span-2 text-xs text-red-600">Closing time must be after opening.</p>
          )}
        </fieldset>

        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="col-span-2 mb-2 font-semibold">Delivery cycle</legend>
          <Field label="Every">
            <select
              value={tenant.slot_interval_minutes}
              onChange={(e) => update("slot_interval_minutes", Number(e.target.value))}
              className="input"
            >
              {INTERVALS.map((i) => (
                <option key={i} value={i}>
                  {i} minutes
                </option>
              ))}
            </select>
          </Field>
          <Field label="Max orders / slot">
            <input
              type="number"
              min={1}
              value={tenant.slot_quota}
              onChange={(e) => update("slot_quota", Math.max(1, Number(e.target.value)))}
              className="input"
            />
          </Field>
          <Field label="Min. lead time (min)">
            <input
              type="number"
              min={0}
              step={5}
              value={tenant.lead_time_minutes}
              onChange={(e) => update("lead_time_minutes", Math.max(0, Number(e.target.value)))}
              className="input"
            />
          </Field>
          <Field label="Delivery fee (Rp)">
            <input
              type="number"
              min={0}
              step={1000}
              disabled={!tenant.offers_delivery}
              value={tenant.delivery_fee}
              onChange={(e) => update("delivery_fee", Math.max(0, Number(e.target.value)))}
              className="input disabled:opacity-50"
            />
          </Field>
        </fieldset>

        <button
          type="submit"
          disabled={!hoursValid}
          className="w-full rounded-xl bg-brand-500 py-2.5 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          {saved ? "Saved ✓" : "Save settings"}
        </button>
      </form>

      <section className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Today&apos;s slots</h2>
          <p className="text-xs text-muted">
            {slots.length} slots · up to {slots.length * tenant.slot_quota} orders/day
          </p>
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {slots.map((s) => {
            const pct = Math.min(100, (s.booked / tenant.slot_quota) * 100);
            const closed = now !== null && s.minutes < now + tenant.lead_time_minutes;
            return (
              <li
                key={s.minutes}
                className={clsx("rounded-xl border border-line p-3", closed && "opacity-50")}
              >
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold tabular-nums">{s.label}</span>
                  <span className="text-xs text-muted">
                    {closed ? "Closed" : s.status === "full" ? "Full" : `${s.remaining} left`}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className={clsx("h-full", pct >= 100 ? "bg-red-500" : "bg-brand-500")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted tabular-nums">
                  {s.booked}/{tenant.slot_quota} orders
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <div className="mt-1 text-sm text-ink">{children}</div>
    </label>
  );
}

"use client";

import { useActionState, useState } from "react";
import clsx from "clsx";
import type { Tenant } from "@/lib/types";
import { slotAvailability } from "@/lib/scheduling";
import { pickSettings, type ShopSettings } from "@/lib/tenant-form";
import { useNowMinutes } from "@/lib/use-now";
import { updateShopSettings } from "@/app/dashboard/actions";
import { FormAlert, SubmitButton } from "./auth/form-ui";
import { SettingsFields } from "./tenant/shop-fields";

export function TenantSettings({
  initial,
  bookings,
}: {
  initial: Tenant;
  bookings: Record<number, number>;
}) {
  const [settings, setSettings] = useState<ShopSettings>(() => pickSettings(initial));
  const [state, action, pending] = useActionState(updateShopSettings, {});
  const now = useNowMinutes();

  // Changing the cycle moves the slots, so today's counts only apply to the saved cycle.
  const previewBookings =
    settings.slot_interval_minutes === initial.slot_interval_minutes &&
    settings.open_time === initial.open_time
      ? bookings
      : {};
  const slots = slotAvailability({ ...settings, lead_time_minutes: 0 }, 0, previewBookings);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <form action={action} className="card space-y-5 p-5">
        <SettingsFields value={settings} onChange={setSettings} />
        <FormAlert state={state} />
        <SubmitButton pending={pending}>Simpan pengaturan</SubmitButton>
      </form>

      <section className="card p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Slot hari ini</h2>
          <p className="text-xs text-muted">
            {slots.length} slot · maks. {slots.length * settings.slot_quota} pesanan/hari
          </p>
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {slots.map((s) => {
            const pct = Math.min(100, (s.booked / settings.slot_quota) * 100);
            const closed = now !== null && s.minutes < now + settings.lead_time_minutes;
            return (
              <li
                key={s.minutes}
                className={clsx("rounded-xl border border-line p-3", closed && "opacity-50")}
              >
                <div className="flex items-baseline justify-between text-sm">
                  <span className="font-semibold tabular-nums">{s.label}</span>
                  <span className="text-xs text-muted">
                    {closed ? "Lewat" : s.status === "full" ? "Penuh" : `sisa ${s.remaining}`}
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                  <div
                    className={clsx("h-full", pct >= 100 ? "bg-red-500" : "bg-brand-500")}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-muted tabular-nums">
                  {s.booked}/{settings.slot_quota} pesanan
                </p>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

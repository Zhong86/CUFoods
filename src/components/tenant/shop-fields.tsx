"use client";

import { useState } from "react";
import clsx from "clsx";
import type { Fulfillment } from "@/lib/types";
import { FULFILLMENT_OPTIONS, WEEKDAYS, offeredFulfillments } from "@/lib/scheduling";
import { SLOT_INTERVALS, slugify, type ShopProfile, type ShopSettings } from "@/lib/tenant-form";
import { LocationPicker } from "../map";

const OFFER_KEY: Record<Fulfillment, "offers_dine_in" | "offers_pickup" | "offers_delivery"> = {
  dine_in: "offers_dine_in",
  pickup: "offers_pickup",
  delivery: "offers_delivery",
};

export const DEFAULT_SETTINGS: ShopSettings = {
  open_time: "08:00",
  close_time: "17:00",
  uses_slots: true,
  slot_interval_minutes: 30,
  slot_quota: 10,
  lead_time_minutes: 30,
  offers_dine_in: false,
  offers_pickup: true,
  offers_delivery: false,
  delivery_fee: 5000,
  free_delivery_min_items: 0,
  closed_weekdays: [0],
};

/**
 * The shop's profile. `part` splits it so the setup form can put payment between the
 * details and the map: "about" (name, link, description, WhatsApp and its alerts),
 * "location" (map and location detail), or both. Uncontrolled except the auto-filled link
 * and the alerts switch.
 */
export function ProfileFields({
  initial,
  part = "all",
}: {
  initial?: Partial<ShopProfile>;
  part?: "all" | "about" | "location";
}) {
  const [name, setName] = useState(initial?.name ?? "");
  // follow the name until the tenant edits the link themselves
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const [waNotify, setWaNotify] = useState(initial?.wa_notify ?? true);
  const shownSlug = slugTouched ? slug : slugify(name);
  const pinned =
    initial?.latitude != null && initial?.longitude != null
      ? { latitude: initial.latitude, longitude: initial.longitude, address: initial.address ?? "" }
      : null;

  return (
    <div className="space-y-3">
      {part !== "location" && (
        <>
          <TextInput
            label="Nama toko"
            name="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="contoh: Warung Bu Sri"
          />
          <label className="block text-xs text-muted">
            Link toko
            <div className="input mt-1 flex items-center gap-0 p-0 text-sm text-ink">
              <span className="pl-3 whitespace-nowrap text-muted">/tenants/</span>
              <input
                name="slug"
                required
                value={shownSlug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                }}
                onBlur={() => setSlug(slugify(shownSlug))}
                className="w-full bg-transparent py-2 pr-3 outline-none"
              />
            </div>
          </label>
          <label className="block text-xs text-muted">
            Deskripsi
            <textarea
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={initial?.description ?? ""}
              placeholder="Apa yang spesial dari makananmu?"
              className="input mt-1 text-sm text-ink"
            />
          </label>
          <TextInput
            label="WhatsApp toko"
            name="contact_phone"
            type="tel"
            defaultValue={initial?.contact_phone ?? ""}
            placeholder="08xx…"
          />
          <input type="hidden" name="wa_notify" value={String(waNotify)} />
          <label className="flex items-start justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
            <span>
              <span className="block font-medium">Kirim pesanan baru ke WhatsApp</span>
              <span className="block text-xs text-muted">
                Pesanan baru, bukti bayar dan laporan dikirim ke nomor di atas (atau nomor HP akunmu
                jika kosong).
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="mt-1 size-4 shrink-0 accent-brand-500"
              checked={waNotify}
              onChange={(e) => setWaNotify(e.target.checked)}
            />
          </label>
        </>
      )}
      {part !== "about" && (
        <>
          <div className="block text-xs text-muted">
            <span className="mb-1 block">Lokasi toko di peta</span>
            <div className="text-ink">
              <LocationPicker initial={pinned} />
            </div>
          </div>
          <TextInput
            label="Detail lokasi (opsional)"
            name="location"
            defaultValue={initial?.location ?? ""}
            placeholder="contoh: Food court lantai 1, stan 4"
          />
        </>
      )}
    </div>
  );
}

/**
 * Options (with the delivery fee), hours, closing days, prep time and the order cycle.
 * Controlled so the slot
 * preview can react; values are submitted through hidden inputs because a disabled
 * checkbox wouldn't be posted.
 */
export function SettingsFields({
  value,
  onChange,
  inUse,
  minQuota = 1,
}: {
  value: ShopSettings;
  onChange: (next: ShopSettings) => void;
  /** unfinished orders per option: an option in use can't be switched off */
  inUse?: Record<Fulfillment, number>;
  /** lowest default quota allowed (orders already booked in upcoming slots) */
  minQuota?: number;
}) {
  const offered = offeredFulfillments(value);
  const set = <K extends keyof ShopSettings>(key: K, v: ShopSettings[K]) =>
    onChange({ ...value, [key]: v });
  const hoursValid = value.open_time < value.close_time;

  return (
    <div className="space-y-5">
      {Object.entries(value).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={String(v ?? "")} />
      ))}

      <fieldset>
        <legend className="font-semibold">Pilihan pesanan</legend>
        <p className="mb-2 text-xs text-muted">Pilih minimal satu.</p>
        <div className="grid gap-2">
          {FULFILLMENT_OPTIONS.map(({ value: option, label }) => {
            const checked = offered.includes(option);
            const isLast = checked && offered.length === 1;
            const busy = checked ? (inUse?.[option] ?? 0) : 0;
            return (
              <div
                key={option}
                className={clsx(
                  "rounded-xl border text-sm",
                  checked ? "border-brand-500 bg-brand-50" : "border-line",
                )}
              >
                <label className="flex items-center justify-between px-3 py-2">
                  <span>
                    {label}
                    {busy > 0 && (
                      <span className="block text-[11px] text-muted">
                        {busy} pesanan belum selesai, belum bisa dimatikan
                      </span>
                    )}
                  </span>
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-500"
                    checked={checked}
                    disabled={isLast || busy > 0}
                    title={
                      busy > 0
                        ? "Selesaikan pesanan yang memakai pilihan ini dulu"
                        : isLast
                          ? "Minimal satu pilihan harus aktif"
                          : undefined
                    }
                    onChange={(e) => set(OFFER_KEY[option], e.target.checked)}
                  />
                </label>
                {option === "delivery" && checked && (
                  <div className="grid grid-cols-2 gap-3 border-t border-brand-200 px-3 py-2">
                    <TextInput
                      label="Ongkos antar (Rp)"
                      type="number"
                      min={0}
                      step={1000}
                      value={value.delivery_fee}
                      onChange={(e) => set("delivery_fee", Math.max(0, Number(e.target.value)))}
                    />
                    <TextInput
                      label="Gratis ongkir mulai (porsi)"
                      type="number"
                      min={0}
                      max={100}
                      value={value.free_delivery_min_items}
                      onChange={(e) =>
                        set("free_delivery_min_items", Math.max(0, Number(e.target.value) || 0))
                      }
                    />
                    <p className="col-span-2 text-[11px] text-muted">
                      {value.free_delivery_min_items > 0
                        ? `Pesanan berisi ${value.free_delivery_min_items} porsi atau lebih diantar gratis.`
                        : "0 berarti tidak ada gratis ongkir."}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="col-span-2 mb-2 font-semibold">Jam buka (WIB)</legend>
        <TextInput
          label="Buka"
          type="time"
          value={value.open_time}
          onChange={(e) => set("open_time", e.target.value)}
        />
        <TextInput
          label="Tutup"
          type="time"
          value={value.close_time}
          onChange={(e) => set("close_time", e.target.value)}
        />
        {!hoursValid && (
          <p className="col-span-2 text-xs text-red-600">Jam tutup harus setelah jam buka.</p>
        )}
      </fieldset>

      <fieldset>
        <legend className="font-semibold">Hari libur</legend>
        <p className="mb-2 text-xs text-muted">
          Tidak ada pesanan di hari libur. Ketuk untuk memilih.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((day, i) => {
            const closed = value.closed_weekdays.includes(i);
            const lastOpen = !closed && value.closed_weekdays.length === 6;
            return (
              <button
                key={day}
                type="button"
                aria-pressed={closed}
                disabled={lastOpen}
                title={lastOpen ? "Toko harus buka minimal satu hari" : undefined}
                onClick={() =>
                  set(
                    "closed_weekdays",
                    closed
                      ? value.closed_weekdays.filter((d) => d !== i)
                      : [...value.closed_weekdays, i].sort(),
                  )
                }
                className={clsx(
                  "rounded-full border px-3 py-1 text-sm",
                  closed
                    ? "border-red-300 bg-red-50 text-red-700"
                    : "border-line hover:border-brand-500 disabled:opacity-40",
                )}
              >
                {day}
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold">Waktu persiapan minimal</legend>
        <p className="mb-2 text-xs text-muted">
          Pesanan paling cepat untuk {value.lead_time_minutes} menit dari sekarang, jadi tidak ada
          pesanan mendadak.
        </p>
        <TextInput
          label="Menit"
          type="number"
          min={0}
          max={720}
          step={5}
          value={value.lead_time_minutes}
          onChange={(e) => set("lead_time_minutes", Math.max(0, Number(e.target.value)))}
        />
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="sr-only">Siklus pesanan</legend>
        <label className="col-span-2 flex items-start justify-between gap-3">
          <span>
            <span className="block font-semibold">Siklus pesanan</span>
            <span className="block text-xs text-muted">
              {value.uses_slots
                ? "Mahasiswa memilih slot jam, tiap slot punya batas pesanan."
                : "Mati: mahasiswa memilih jam sendiri selama jam buka, tanpa batas per slot."}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            className="mt-1 size-4 shrink-0 accent-brand-500"
            checked={value.uses_slots}
            onChange={(e) => set("uses_slots", e.target.checked)}
          />
        </label>
        {value.uses_slots && (
          <label className="block text-xs text-muted">
            Setiap
            <select
              value={value.slot_interval_minutes}
              onChange={(e) => set("slot_interval_minutes", Number(e.target.value))}
              className="input mt-1 text-sm text-ink"
            >
              {SLOT_INTERVALS.map((i) => (
                <option key={i} value={i}>
                  {i} menit
                </option>
              ))}
            </select>
          </label>
        )}
        {value.uses_slots && (
          <TextInput
            label="Batas default / slot"
            type="number"
            min={minQuota}
            title={
              minQuota > 1
                ? `Minimal ${minQuota}: sudah ada slot dengan ${minQuota} pesanan`
                : undefined
            }
            value={value.slot_quota}
            onChange={(e) => set("slot_quota", Math.max(minQuota, Number(e.target.value)))}
          />
        )}
      </fieldset>
    </div>
  );
}

function TextInput({
  label,
  ...input
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <input {...input} className="input mt-1 text-sm text-ink disabled:opacity-50" />
    </label>
  );
}

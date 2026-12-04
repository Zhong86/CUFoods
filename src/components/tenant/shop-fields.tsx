"use client";

import { useState } from "react";
import clsx from "clsx";
import { CalendarClock, Repeat } from "lucide-react";
import type { Fulfillment, OrderMode } from "@/lib/types";
import {
  FULFILLMENT_OPTIONS,
  WEEKDAYS,
  offeredFulfillments,
  todayInJakarta,
} from "@/lib/scheduling";
import {
  MAX_PO_STOCK,
  SLOT_INTERVALS,
  slugify,
  type ShopProfile,
  type ShopSettings,
} from "@/lib/tenant-form";
import { LocationPicker } from "../map";

const OFFER_KEY: Record<Fulfillment, "offers_dine_in" | "offers_pickup" | "offers_delivery"> = {
  dine_in: "offers_dine_in",
  pickup: "offers_pickup",
  delivery: "offers_delivery",
};

export const DEFAULT_SETTINGS: ShopSettings = {
  open_time: "08:00",
  close_time: "17:00",
  slot_interval_minutes: 30,
  slot_quota: 10,
  lead_time_minutes: 30,
  offers_dine_in: false,
  offers_pickup: true,
  offers_delivery: false,
  delivery_fee: 5000,
  closed_weekdays: [0],
  order_mode: "cycle",
  po_stock: null,
  po_date: null,
};

const MODES: { value: OrderMode; label: string; body: string; Icon: typeof Repeat }[] = [
  {
    value: "cycle",
    label: "Siklus harian",
    body: "Mahasiswa memilih jam hari ini, tiap beberapa menit.",
    Icon: Repeat,
  },
  {
    value: "po",
    label: "Pre-order (PO)",
    body: "Stok terbatas, semua diambil di satu tanggal.",
    Icon: CalendarClock,
  },
];

/** Name, link, cuisine, map location, description. Uncontrolled except the auto-filled link. */
export function ProfileFields({ initial }: { initial?: Partial<ShopProfile> }) {
  const [name, setName] = useState(initial?.name ?? "");
  // follow the name until the tenant edits the link themselves
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initial?.slug));
  const shownSlug = slugTouched ? slug : slugify(name);
  const pinned =
    initial?.latitude != null && initial?.longitude != null
      ? { latitude: initial.latitude, longitude: initial.longitude, address: initial.address ?? "" }
      : null;

  return (
    <div className="space-y-3">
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
      <TextInput
        label="Jenis masakan"
        name="cuisine"
        defaultValue={initial?.cuisine}
        placeholder="Indonesia, Jepang, Kopi…"
      />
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
      <TextInput
        label="WhatsApp toko (untuk mahasiswa)"
        name="contact_phone"
        type="tel"
        defaultValue={initial?.contact_phone ?? ""}
        placeholder="08xx…"
      />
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
    </div>
  );
}

/**
 * Order mode, options, hours and cycle (or PO stock and date). Controlled so the slot
 * preview can react; values are submitted through hidden inputs because a disabled
 * checkbox wouldn't be posted.
 */
export function SettingsFields({
  value,
  onChange,
  inUse,
  minQuota = 1,
  minStock = 1,
}: {
  value: ShopSettings;
  onChange: (next: ShopSettings) => void;
  /** unfinished orders per option: an option in use can't be switched off */
  inUse?: Record<Fulfillment, number>;
  /** lowest default quota allowed (orders already booked in upcoming slots) */
  minQuota?: number;
  /** lowest PO stock allowed (portions already sold) */
  minStock?: number;
}) {
  const offered = offeredFulfillments(value);
  const set = <K extends keyof ShopSettings>(key: K, v: ShopSettings[K]) =>
    onChange({ ...value, [key]: v });
  const hoursValid = value.open_time < value.close_time;
  const isPo = value.order_mode === "po";

  return (
    <div className="space-y-5">
      {Object.entries(value).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={String(v ?? "")} />
      ))}

      <fieldset>
        <legend className="mb-2 font-semibold">Cara menerima pesanan</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {MODES.map(({ value: mode, label, body, Icon }) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={value.order_mode === mode}
              onClick={() => set("order_mode", mode)}
              className={clsx(
                "rounded-xl border p-3 text-left text-sm transition",
                value.order_mode === mode
                  ? "border-brand-500 bg-brand-50"
                  : "border-line hover:border-brand-500",
              )}
            >
              <Icon className="mb-1 size-4 text-brand-600" />
              <span className="block font-medium">{label}</span>
              <span className="text-[11px] text-muted">{body}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {isPo && (
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="col-span-2 mb-2 font-semibold">Pre-order</legend>
          <TextInput
            label="Total stok (porsi)"
            type="number"
            min={minStock}
            max={MAX_PO_STOCK}
            title={
              minStock > 1 ? `Minimal ${minStock}: sudah terjual ${minStock} porsi` : undefined
            }
            value={value.po_stock ?? ""}
            onChange={(e) =>
              set(
                "po_stock",
                e.target.value === "" ? null : Math.max(minStock, Number(e.target.value)),
              )
            }
          />
          <TextInput
            label="Tanggal ambil"
            type="date"
            min={todayInJakarta()}
            value={value.po_date ?? ""}
            onChange={(e) => set("po_date", e.target.value || null)}
          />
          <p className="col-span-2 text-xs text-muted">
            Stok dihitung dari semua menu. Mahasiswa mengambil pesanan di tanggal ini pada jam ambil
            di bawah.
          </p>
        </fieldset>
      )}

      <fieldset>
        <legend className="font-semibold">Pilihan pesanan</legend>
        <p className="mb-2 text-xs text-muted">Pilih minimal satu.</p>
        <div className="grid gap-2">
          {FULFILLMENT_OPTIONS.map(({ value: option, label }) => {
            const checked = offered.includes(option);
            const isLast = checked && offered.length === 1;
            const busy = checked ? (inUse?.[option] ?? 0) : 0;
            return (
              <label
                key={option}
                className={clsx(
                  "flex items-center justify-between rounded-xl border px-3 py-2 text-sm",
                  checked ? "border-brand-500 bg-brand-50" : "border-line",
                )}
              >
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
            );
          })}
        </div>
      </fieldset>

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="col-span-2 mb-2 font-semibold">
          {isPo ? "Jam ambil (WIB)" : "Jam buka (WIB)"}
        </legend>
        <TextInput
          label={isPo ? "Mulai" : "Buka"}
          type="time"
          value={value.open_time}
          onChange={(e) => set("open_time", e.target.value)}
        />
        <TextInput
          label={isPo ? "Sampai" : "Tutup"}
          type="time"
          value={value.close_time}
          onChange={(e) => set("close_time", e.target.value)}
        />
        {!hoursValid && (
          <p className="col-span-2 text-xs text-red-600">Jam tutup harus setelah jam buka.</p>
        )}
      </fieldset>

      {/* PO orders are all collected on one date, so weekly closing days don't apply */}
      {!isPo && (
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
      )}

      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="col-span-2 mb-2 font-semibold">
          {isPo ? "Batas pesanan" : "Siklus pesanan"}
        </legend>
        {!isPo && (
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
        {!isPo && (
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
        <TextInput
          label={isPo ? "Tutup PO (menit sebelum ambil)" : "Min. waktu siap (menit)"}
          type="number"
          min={0}
          step={5}
          value={value.lead_time_minutes}
          onChange={(e) => set("lead_time_minutes", Math.max(0, Number(e.target.value)))}
        />
        <TextInput
          label="Ongkos antar (Rp)"
          type="number"
          min={0}
          step={1000}
          disabled={!value.offers_delivery}
          value={value.delivery_fee}
          onChange={(e) => set("delivery_fee", Math.max(0, Number(e.target.value)))}
        />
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

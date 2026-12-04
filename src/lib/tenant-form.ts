// Parses and validates tenant forms. Mirrors the CHECK constraints on public.tenants,
// so users get a friendly message instead of a database error.
import type { Tenant } from "./types";
import { timeToMinutes, todayInJakarta } from "./scheduling";

export const SLOT_INTERVALS = [10, 15, 20, 30, 45, 60] as const;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type ShopProfile = Pick<
  Tenant,
  | "name"
  | "slug"
  | "cuisine"
  | "location"
  | "description"
  | "address"
  | "latitude"
  | "longitude"
  | "contact_phone"
>;

export type ShopSettings = Pick<
  Tenant,
  | "open_time"
  | "close_time"
  | "slot_interval_minutes"
  | "slot_quota"
  | "lead_time_minutes"
  | "offers_dine_in"
  | "offers_pickup"
  | "offers_delivery"
  | "delivery_fee"
  | "closed_weekdays"
  | "order_mode"
  | "po_stock"
  | "po_date"
>;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
const int = (fd: FormData, key: string) => Number.parseInt(text(fd, key), 10);
const bool = (fd: FormData, key: string) => fd.get(key) === "true" || fd.get(key) === "on";

export function parseShopProfile(fd: FormData): Result<ShopProfile> {
  const name = text(fd, "name");
  const slug = slugify(text(fd, "slug") || name);
  const latitude = Number.parseFloat(text(fd, "latitude"));
  const longitude = Number.parseFloat(text(fd, "longitude"));
  if (name.length < 2) return { ok: false, error: "Nama toko terlalu pendek." };
  if (name.length > 80) return { ok: false, error: "Nama toko terlalu panjang." };
  if (slug.length < 2) return { ok: false, error: "Link toko harus berisi huruf atau angka." };
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return { ok: false, error: "Tandai lokasi tokomu di peta." };
  }

  return {
    ok: true,
    data: {
      name,
      slug,
      cuisine: text(fd, "cuisine").slice(0, 60),
      location: text(fd, "location").slice(0, 120) || null,
      description: text(fd, "description").slice(0, 500) || null,
      address: text(fd, "address").slice(0, 300) || null,
      contact_phone: text(fd, "contact_phone").replace(/[^\d+ -]/g, "").slice(0, 20) || null,
      latitude,
      longitude,
    },
  };
}

/** Form values echoed back after an error (all strings) -> fields for ProfileFields. */
export function profileFromValues(values: Record<string, string> | undefined): Partial<ShopProfile> {
  if (!values) return {};
  const num = (v: string | undefined) => (v ? Number.parseFloat(v) : null);
  return {
    name: values.name,
    slug: values.slug,
    cuisine: values.cuisine,
    location: values.location || null,
    description: values.description || null,
    address: values.address || null,
    contact_phone: values.contact_phone || null,
    latitude: num(values.latitude),
    longitude: num(values.longitude),
  };
}

export const MAX_PO_STOCK = 5000;

export function parseShopSettings(fd: FormData): Result<ShopSettings> {
  const isPo = text(fd, "order_mode") === "po";
  const data: ShopSettings = {
    open_time: text(fd, "open_time"),
    close_time: text(fd, "close_time"),
    slot_interval_minutes: int(fd, "slot_interval_minutes"),
    slot_quota: int(fd, "slot_quota"),
    lead_time_minutes: int(fd, "lead_time_minutes"),
    offers_dine_in: bool(fd, "offers_dine_in"),
    offers_pickup: bool(fd, "offers_pickup"),
    offers_delivery: bool(fd, "offers_delivery"),
    delivery_fee: int(fd, "delivery_fee") || 0,
    // hidden input holds "0,6"
    closed_weekdays: [
      ...new Set(
        text(fd, "closed_weekdays")
          .split(",")
          .filter(Boolean)
          .map(Number)
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
      ),
    ].sort(),
    order_mode: isPo ? "po" : "cycle",
    // kept when switching back to cycle, so the next PO starts from the last one
    po_stock: int(fd, "po_stock") || null,
    po_date: /^\d{4}-\d{2}-\d{2}$/.test(text(fd, "po_date")) ? text(fd, "po_date") : null,
  };

  const timeOk = (t: string) => /^\d{2}:\d{2}$/.test(t);
  if (!timeOk(data.open_time) || !timeOk(data.close_time)) {
    return { ok: false, error: "Masukkan jam buka yang valid." };
  }
  if (timeToMinutes(data.open_time) >= timeToMinutes(data.close_time)) {
    return { ok: false, error: "Jam tutup harus setelah jam buka." };
  }
  if (!(SLOT_INTERVALS as readonly number[]).includes(data.slot_interval_minutes)) {
    return { ok: false, error: "Pilih siklus pesanan dari daftar." };
  }
  if (!(data.slot_quota >= 1 && data.slot_quota <= 500)) {
    return { ok: false, error: "Maks. pesanan per slot harus 1–500." };
  }
  if (!(data.lead_time_minutes >= 0 && data.lead_time_minutes <= 720)) {
    return { ok: false, error: "Waktu siap harus 0–720 menit." };
  }
  if (!data.offers_dine_in && !data.offers_pickup && !data.offers_delivery) {
    return { ok: false, error: "Pilih minimal satu pilihan pesanan." };
  }
  if (data.delivery_fee < 0) return { ok: false, error: "Ongkos antar tidak boleh negatif." };
  if (data.closed_weekdays.length >= 7) {
    return { ok: false, error: "Toko harus buka minimal satu hari dalam seminggu." };
  }
  if (isPo) {
    if (!(data.po_stock !== null && data.po_stock >= 1 && data.po_stock <= MAX_PO_STOCK)) {
      return { ok: false, error: `Total stok PO harus 1–${MAX_PO_STOCK} porsi.` };
    }
    if (!data.po_date) return { ok: false, error: "Pilih tanggal ambil PO." };
    if (data.po_date < todayInJakarta()) {
      return { ok: false, error: "Tanggal ambil PO tidak boleh sebelum hari ini." };
    }
  }

  return { ok: true, data };
}

const SETTINGS_KEYS = [
  "open_time",
  "close_time",
  "slot_interval_minutes",
  "slot_quota",
  "lead_time_minutes",
  "offers_dine_in",
  "offers_pickup",
  "offers_delivery",
  "delivery_fee",
  "closed_weekdays",
  "order_mode",
  "po_stock",
  "po_date",
] as const satisfies readonly (keyof ShopSettings)[];

export function pickSettings(tenant: ShopSettings): ShopSettings {
  return Object.fromEntries(SETTINGS_KEYS.map((k) => [k, tenant[k]])) as ShopSettings;
}

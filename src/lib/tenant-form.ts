// Parses and validates tenant forms. Mirrors the CHECK constraints on public.tenants,
// so users get a friendly message instead of a database error.
import type { Tenant } from "./types";
import { timeToMinutes } from "./scheduling";
import { tenantImagePrefix } from "./storage";

export const SLOT_INTERVALS = [10, 15, 20, 30, 45, 60] as const;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type ShopProfile = Pick<
  Tenant,
  | "name"
  | "slug"
  | "location"
  | "description"
  | "address"
  | "latitude"
  | "longitude"
  | "contact_phone"
  | "wa_notify"
>;

export type ShopSettings = Pick<
  Tenant,
  | "open_time"
  | "close_time"
  | "uses_slots"
  | "slot_interval_minutes"
  | "slot_quota"
  | "lead_time_minutes"
  | "offers_dine_in"
  | "offers_pickup"
  | "offers_delivery"
  | "delivery_fee"
  | "free_delivery_min_items"
  | "closed_weekdays"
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
      location: text(fd, "location").slice(0, 120) || null,
      description: text(fd, "description").slice(0, 500) || null,
      address: text(fd, "address").slice(0, 300) || null,
      contact_phone: text(fd, "contact_phone").replace(/[^\d+ -]/g, "").slice(0, 20) || null,
      wa_notify: bool(fd, "wa_notify"),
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
    location: values.location || null,
    description: values.description || null,
    address: values.address || null,
    contact_phone: values.contact_phone || null,
    wa_notify: values.wa_notify !== "false",
    latitude: num(values.latitude),
    longitude: num(values.longitude),
  };
}

export function parseShopSettings(fd: FormData): Result<ShopSettings> {
  const data: ShopSettings = {
    open_time: text(fd, "open_time"),
    close_time: text(fd, "close_time"),
    uses_slots: bool(fd, "uses_slots"),
    slot_interval_minutes: int(fd, "slot_interval_minutes"),
    slot_quota: int(fd, "slot_quota"),
    lead_time_minutes: int(fd, "lead_time_minutes"),
    offers_dine_in: bool(fd, "offers_dine_in"),
    offers_pickup: bool(fd, "offers_pickup"),
    offers_delivery: bool(fd, "offers_delivery"),
    delivery_fee: int(fd, "delivery_fee") || 0,
    free_delivery_min_items: int(fd, "free_delivery_min_items") || 0,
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
    return { ok: false, error: "Waktu persiapan minimal harus 0–720 menit." };
  }
  if (!data.offers_dine_in && !data.offers_pickup && !data.offers_delivery) {
    return { ok: false, error: "Pilih minimal satu pilihan pesanan." };
  }
  if (data.delivery_fee < 0) return { ok: false, error: "Ongkos antar tidak boleh negatif." };
  // only matters for shops that deliver; otherwise it is left at "never free"
  if (!(data.free_delivery_min_items >= 0 && data.free_delivery_min_items <= 100)) {
    if (data.offers_delivery) {
      return { ok: false, error: "Gratis ongkir harus 0–100 porsi (0 berarti tidak ada)." };
    }
    data.free_delivery_min_items = 0;
  }
  if (data.closed_weekdays.length >= 7) {
    return { ok: false, error: "Toko harus buka minimal satu hari dalam seminggu." };
  }
  return { ok: true, data };
}

const SETTINGS_KEYS = [
  "open_time",
  "close_time",
  "uses_slots",
  "slot_interval_minutes",
  "slot_quota",
  "lead_time_minutes",
  "offers_dine_in",
  "offers_pickup",
  "offers_delivery",
  "delivery_fee",
  "free_delivery_min_items",
  "closed_weekdays",
] as const satisfies readonly (keyof ShopSettings)[];

export function pickSettings(tenant: ShopSettings): ShopSettings {
  return Object.fromEntries(SETTINGS_KEYS.map((k) => [k, tenant[k]])) as ShopSettings;
}

export type ShopPayment = Pick<
  Tenant,
  "accepts_cash" | "qris_image_url" | "bank_name" | "bank_account_number" | "bank_account_holder"
>;

/** Largest QRIS image sent with the new-shop form (the bucket allows 2 MB). */
export const MAX_QRIS_BYTES = 2 * 1024 * 1024;

/**
 * Cash / QRIS / transfer, at least one. `tenantId` is null while creating the shop: the
 * QRIS image then arrives as a file (`qris_file`) to store once the shop exists, instead
 * of an uploaded URL.
 */
export function parsePayment(
  fd: FormData,
  tenantId: string | null,
): Result<ShopPayment & { qrisFile: File | null }> {
  const useQris = bool(fd, "use_qris");
  const useBank = bool(fd, "use_bank");
  const url = text(fd, "image_url") || null;
  const file = fd.get("qris_file");
  const qrisFile = useQris && file instanceof File && file.size > 0 ? file : null;
  const field = (key: string, max: number) => text(fd, key).slice(0, max) || null;
  const data = {
    accepts_cash: bool(fd, "accepts_cash"),
    qris_image_url: useQris ? url : null,
    bank_name: useBank ? field("bank_name", 40) : null,
    bank_account_number: useBank ? field("bank_account_number", 30) : null,
    bank_account_holder: useBank ? field("bank_account_holder", 80) : null,
    qrisFile,
  };

  if (!data.accepts_cash && !useQris && !useBank) {
    return { ok: false, error: "Pilih minimal satu cara bayar: tunai, QRIS atau transfer." };
  }
  if (useQris) {
    if (
      tenantId &&
      data.qris_image_url &&
      !data.qris_image_url.startsWith(tenantImagePrefix(tenantId))
    ) {
      return { ok: false, error: "Unggah ulang gambar QRIS." };
    }
    if (!data.qris_image_url && !qrisFile) {
      return { ok: false, error: "Unggah gambar QRIS tokomu." };
    }
    if (qrisFile && (!qrisFile.type.startsWith("image/") || qrisFile.size > MAX_QRIS_BYTES)) {
      return { ok: false, error: "Gambar QRIS harus berupa gambar, maks. 2 MB." };
    }
  }
  if (useBank) {
    if (!data.bank_name || !data.bank_account_number || !data.bank_account_holder) {
      return { ok: false, error: "Isi nama bank, nomor rekening dan atas nama." };
    }
    if (!/^[0-9 -]{5,30}$/.test(data.bank_account_number)) {
      return { ok: false, error: "Nomor rekening hanya boleh berisi angka." };
    }
  }
  return { ok: true, data };
}

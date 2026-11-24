// Parses and validates tenant forms. Mirrors the CHECK constraints on public.tenants,
// so users get a friendly message instead of a database error.
import type { Tenant } from "./types";
import { timeToMinutes } from "./scheduling";

export const SLOT_INTERVALS = [10, 15, 20, 30, 45, 60] as const;

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type ShopProfile = Pick<Tenant, "name" | "slug" | "cuisine" | "location" | "description">;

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
  if (name.length < 2) return { ok: false, error: "Shop name is too short." };
  if (name.length > 80) return { ok: false, error: "Shop name is too long." };
  if (slug.length < 2) return { ok: false, error: "Choose a shop link with letters or numbers." };

  return {
    ok: true,
    data: {
      name,
      slug,
      cuisine: text(fd, "cuisine").slice(0, 60),
      location: text(fd, "location").slice(0, 120) || null,
      description: text(fd, "description").slice(0, 500) || null,
    },
  };
}

export function parseShopSettings(fd: FormData): Result<ShopSettings> {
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
  };

  const timeOk = (t: string) => /^\d{2}:\d{2}$/.test(t);
  if (!timeOk(data.open_time) || !timeOk(data.close_time)) {
    return { ok: false, error: "Enter valid opening hours." };
  }
  if (timeToMinutes(data.open_time) >= timeToMinutes(data.close_time)) {
    return { ok: false, error: "Closing time must be after opening time." };
  }
  if (!(SLOT_INTERVALS as readonly number[]).includes(data.slot_interval_minutes)) {
    return { ok: false, error: "Pick a delivery cycle from the list." };
  }
  if (!(data.slot_quota >= 1 && data.slot_quota <= 500)) {
    return { ok: false, error: "Max orders per slot must be between 1 and 500." };
  }
  if (!(data.lead_time_minutes >= 0 && data.lead_time_minutes <= 720)) {
    return { ok: false, error: "Lead time must be between 0 and 720 minutes." };
  }
  if (!data.offers_dine_in && !data.offers_pickup && !data.offers_delivery) {
    return { ok: false, error: "Offer at least one order option." };
  }
  if (data.delivery_fee < 0) return { ok: false, error: "Delivery fee can't be negative." };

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
] as const satisfies readonly (keyof ShopSettings)[];

export function pickSettings(tenant: ShopSettings): ShopSettings {
  return Object.fromEntries(SETTINGS_KEYS.map((k) => [k, tenant[k]])) as ShopSettings;
}

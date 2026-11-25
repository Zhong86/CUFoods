// Public shop and menu data for students. Cached across requests and refreshed with
// updateTag(CATALOG_TAG) whenever a tenant or admin changes something visible.
import { cacheLife, cacheTag } from "next/cache";
import type { MenuItem, Tenant } from "./types";
import { toSlotQuotas, type SlotQuotas } from "./scheduling";
import { createPublicClient } from "./supabase/public";

export const CATALOG_TAG = "catalog";

// Postgres `time` comes back as "08:00:00"
const trimTimes = (t: Tenant): Tenant => ({
  ...t,
  open_time: t.open_time.slice(0, 5),
  close_time: t.close_time.slice(0, 5),
});

export interface ShopSummary {
  tenant: Tenant;
  prices: number[];
  /** available dishes, for searching across all shops */
  dishes: Pick<MenuItem, "name" | "price">[];
}

type TenantWithItems = Tenant & {
  menu_items: Pick<MenuItem, "name" | "price" | "is_available">[];
};

/** Approved, open shops with their available item prices. */
export async function listShops(): Promise<ShopSummary[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);

  const supabase = createPublicClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from("tenants")
    .select("*, menu_items(name, price, is_available)")
    .eq("is_active", true)
    .eq("is_approved", true)
    .order("rating", { ascending: false })
    .returns<TenantWithItems[]>();

  return (data ?? []).map(({ menu_items, ...tenant }) => {
    const dishes = menu_items
      .filter((m) => m.is_available)
      .map((m) => ({ name: m.name, price: m.price }));
    return { tenant: trimTimes(tenant), prices: dishes.map((d) => d.price), dishes };
  });
}

export async function listShopSlugs(): Promise<string[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);

  const supabase = createPublicClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from("tenants")
    .select("slug")
    .eq("is_active", true)
    .eq("is_approved", true);
  return (data ?? []).map((t) => t.slug as string);
}

/** One shop and its available menu, or null if it doesn't exist or isn't public. */
export async function getShop(
  slug: string,
): Promise<{ tenant: Tenant; menu: MenuItem[]; quotas: SlotQuotas } | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);

  const supabase = createPublicClient();
  if (!supabase) return null;
  const { data } = await supabase
    .from("tenants")
    .select("*, menu_items(*), slot_quotas(slot_time, quota)")
    .eq("slug", slug)
    .eq("is_active", true)
    .eq("is_approved", true)
    .maybeSingle<
      Tenant & { menu_items: MenuItem[]; slot_quotas: { slot_time: string; quota: number }[] }
    >();
  if (!data) return null;

  const { menu_items, slot_quotas, ...tenant } = data;
  return {
    tenant: trimTimes(tenant),
    menu: menu_items
      .filter((m) => m.is_available)
      .sort((a, b) => a.name.localeCompare(b.name)),
    quotas: toSlotQuotas(slot_quotas),
  };
}

export interface ShopReview {
  rating: number;
  comment: string | null;
  reviewer_name: string | null;
  created_at: string;
}

/** A shop's latest reviews (with or without a comment). */
export async function listReviews(tenantId: string, limit = 10): Promise<ShopReview[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(CATALOG_TAG);

  const supabase = createPublicClient();
  if (!supabase) return [];
  const { data } = await supabase
    .from("reviews")
    .select("rating, comment, reviewer_name, created_at")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<ShopReview[]>();
  return data ?? [];
}

// Server-side reads of tenant data. Callers must sit inside <Suspense> (reads the session).
import type { Fulfillment, MenuItem, Tenant } from "./types";
import { createClient } from "./supabase/server";
import { minutesInJakarta, toSlotQuotas, type SlotQuotas } from "./scheduling";

// Postgres returns `time` as "08:00:00"; the app and <input type="time"> use "08:00".
function normalize(row: Tenant): Tenant {
  return { ...row, open_time: row.open_time.slice(0, 5), close_time: row.close_time.slice(0, 5) };
}

export async function getOwnedTenant(ownerId: string): Promise<Tenant | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tenants")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at")
    .limit(1)
    .maybeSingle<Tenant>();
  return data ? normalize(data) : null;
}

/** Any shop by id (an admin managing it; RLS hides what others may not see). */
export async function getTenantById(id: string): Promise<Tenant | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("tenants").select("*").eq("id", id).maybeSingle<Tenant>();
  return data ? normalize(data) : null;
}

/** Today's (WIB) order count per slot, keyed by minute-of-day. */
export async function getTodayBookings(tenantId: string): Promise<Record<number, number>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("slot_bookings", { p_tenant_id: tenantId });
  const counts: Record<number, number> = {};
  for (const row of (data ?? []) as { slot_at: string; booked: number }[]) {
    counts[minutesInJakarta(new Date(row.slot_at))] = row.booked;
  }
  return counts;
}

/** Portions sold of each of the shop's PO items for their current pickup date, by item id. */
export async function getPoSold(tenantId: string): Promise<Record<string, number>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("po_sold", { p_tenant_id: tenantId });
  const rows = Array.isArray(data) ? (data as { menu_item_id: string; sold: number }[]) : [];
  return Object.fromEntries(rows.map((r) => [r.menu_item_id, r.sold]));
}

export interface TenantWithOwner extends Tenant {
  owner: { full_name: string | null; phone: string | null } | null;
}

/** All shops, newest first, with the owner's contact details. Admin-only via RLS. */
export async function getAllTenantsForAdmin(): Promise<TenantWithOwner[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tenants")
    .select("*, owner:profiles(full_name, phone)")
    .order("created_at", { ascending: false })
    .returns<TenantWithOwner[]>();
  return (data ?? []).map((t) => ({ ...t, ...normalize(t) }));
}

/** A tenant's full menu, including hidden items (RLS limits this to visible shops or the owner). */
export async function getMenuItems(tenantId: string): Promise<MenuItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("menu_items")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at")
    .returns<MenuItem[]>();
  return data ?? [];
}

/** The shop's own per-slot quotas (repeat daily). */
export async function getSlotQuotas(tenantId: string): Promise<SlotQuotas> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("slot_quotas")
    .select("slot_time, quota")
    .eq("tenant_id", tenantId);
  return toSlotQuotas(data);
}

/** Unfinished orders per order option: those options can't be switched off yet. */
export async function getUnfinishedByOption(tenantId: string): Promise<Record<Fulfillment, number>> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("fulfillment")
    .eq("tenant_id", tenantId)
    .in("status", ["pending", "confirmed", "preparing", "ready"]);
  const counts: Record<Fulfillment, number> = { dine_in: 0, pickup: 0, delivery: 0 };
  for (const row of (data ?? []) as { fulfillment: Fulfillment }[]) counts[row.fulfillment] += 1;
  return counts;
}

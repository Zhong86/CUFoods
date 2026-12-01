// Server-side order reads (RLS limits each user to their own orders / their shop's orders).
import type { Order, OrderItem, OrderStatus, Tenant } from "./types";
import { createClient } from "./supabase/server";
import { todayInJakarta } from "./scheduling";

export interface StudentOrder extends Order {
  order_items: OrderItem[];
  tenant: Pick<
    Tenant,
    "name" | "slug" | "qris_image_url" | "location" | "address" | "latitude" | "longitude" | "contact_phone"
  > | null;
  /** the student's own review, once the order is completed and rated */
  review: { rating: number; comment: string | null } | null;
}

export interface ShopOrder extends Order {
  order_items: OrderItem[];
  student: { full_name: string | null; phone: string | null } | null;
}

/** Cancel pending orders nobody accepted in time; also runs every minute via pg_cron. */
async function expireUnaccepted(supabase: Awaited<ReturnType<typeof createClient>>) {
  await supabase.rpc("expire_unaccepted_orders");
}

const ACTIVE: OrderStatus[] = ["pending", "confirmed", "preparing", "ready"];

/** Past orders: everything, or only completed / only cancelled (incl. not picked up). */
export type HistoryFilter = "all" | "completed" | "cancelled";

const HISTORY_STATUSES: Record<HistoryFilter, OrderStatus[]> = {
  all: ["completed", "cancelled", "unclaimed"],
  completed: ["completed"],
  cancelled: ["cancelled", "unclaimed"],
};

/** A student's orders in the given statuses, newest first, rows `from`..`to` (inclusive). */
async function studentOrders(
  studentId: string,
  statuses: OrderStatus[],
  from: number,
  to: number,
): Promise<StudentOrder[]> {
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const query = (select: string) =>
    supabase
      .from("orders")
      .select(select)
      .eq("student_id", studentId)
      .in("status", statuses)
      .order("created_at", { ascending: false })
      .range(from, to)
      .returns<StudentOrder[]>();

  const tenantFields = "name, slug, qris_image_url, location, address, latitude, longitude";
  const { data, error } = await query(
    `*, order_items(*), review:reviews(rating, comment), tenant:tenants(${tenantFields}, contact_phone)`,
  );
  if (!error) return data ?? [];

  // Database without the reviews migration yet (no reviews table / contact_phone):
  // still show the orders, just without ratings and the shop's WhatsApp.
  const fallback = await query(`*, order_items(*), tenant:tenants(${tenantFields})`);
  return (fallback.data ?? []).map((o) => ({
    ...o,
    review: null,
    tenant: o.tenant && { ...o.tenant, contact_phone: null },
  }));
}

/** Orders still in progress, newest first. */
export function getMyActiveOrders(studentId: string): Promise<StudentOrder[]> {
  return studentOrders(studentId, ACTIVE, 0, 49);
}

export const HISTORY_PAGE_SIZE = 10;

/** One page (from 1) of finished orders, and whether there are more after it. */
export async function getMyOrderHistory(
  studentId: string,
  page: number,
  filter: HistoryFilter = "all",
  pageSize = HISTORY_PAGE_SIZE,
): Promise<{ orders: StudentOrder[]; hasMore: boolean }> {
  const from = (page - 1) * pageSize;
  // one extra row tells whether a next page exists
  const rows = await studentOrders(studentId, HISTORY_STATUSES[filter], from, from + pageSize);
  return { orders: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

/** All of today's (WIB) orders for a shop, earliest slot first. */
export async function getShopOrdersToday(tenantId: string): Promise<ShopOrder[]> {
  const day = todayInJakarta();
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), student:profiles(full_name, phone)")
    .eq("tenant_id", tenantId)
    .gte("slot_at", `${day}T00:00:00+07:00`)
    .lte("slot_at", `${day}T23:59:59+07:00`)
    .order("slot_at")
    .order("created_at")
    .returns<ShopOrder[]>();
  return data ?? [];
}

/** A shop's orders whose slot falls between two WIB dates (inclusive), oldest first. */
export async function getShopOrdersBetween(
  tenantId: string,
  fromDate: string,
  toDate: string,
): Promise<ShopOrder[]> {
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), student:profiles(full_name, phone)")
    .eq("tenant_id", tenantId)
    .gte("slot_at", `${fromDate}T00:00:00+07:00`)
    .lte("slot_at", `${toDate}T23:59:59+07:00`)
    .order("slot_at")
    .returns<ShopOrder[]>();
  return data ?? [];
}

/** A shop's orders with a student report it hasn't handled yet, oldest report first. */
export async function getOpenIssues(tenantId: string): Promise<ShopOrder[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), student:profiles(full_name, phone)")
    .eq("tenant_id", tenantId)
    .not("issue_reported_at", "is", null)
    .is("issue_resolved_at", null)
    .order("issue_reported_at")
    .returns<ShopOrder[]>();
  // null too on a database without the reports migration
  return data ?? [];
}

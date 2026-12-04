// Server-side order reads (RLS limits each user to their own orders / their shop's orders).
import type { Order, OrderItem, OrderStatus, Tenant } from "./types";
import { createClient } from "./supabase/server";
import { todayInJakarta } from "./scheduling";
import { PROOF_BUCKET } from "./storage";

export interface StudentOrder extends Order {
  order_items: OrderItem[];
  tenant: Pick<
    Tenant,
    | "name"
    | "slug"
    | "qris_image_url"
    | "bank_name"
    | "bank_account_number"
    | "bank_account_holder"
    | "location"
    | "address"
    | "latitude"
    | "longitude"
    | "contact_phone"
  > | null;
  /** the student's own review, once the order is completed and rated */
  review: { rating: number; comment: string | null } | null;
}

export interface ShopOrder extends Order {
  order_items: OrderItem[];
  student: { full_name: string | null; phone: string | null } | null;
  /** short-lived link to the payment proof, when there is one */
  proof_url?: string | null;
}

/** Signed links (1 hour) to the orders' payment proofs; the bucket is private. */
async function withProofUrls(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orders: ShopOrder[],
): Promise<ShopOrder[]> {
  const paths = orders.flatMap((o) => (o.payment_proof_path ? [o.payment_proof_path] : []));
  if (paths.length === 0) return orders;
  const { data } = await supabase.storage.from(PROOF_BUCKET).createSignedUrls(paths, 3600);
  const byPath = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return orders.map((o) => ({
    ...o,
    proof_url: o.payment_proof_path ? (byPath.get(o.payment_proof_path) ?? null) : null,
  }));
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
    `*, order_items(*), review:reviews(rating, comment), tenant:tenants(${tenantFields}, contact_phone, bank_name, bank_account_number, bank_account_holder)`,
  );
  if (!error) return data ?? [];
  const noBank = { bank_name: null, bank_account_number: null, bank_account_holder: null };

  // Database without the transfer migration yet: everything but the bank account.
  const withoutBank = await query(
    `*, order_items(*), review:reviews(rating, comment), tenant:tenants(${tenantFields}, contact_phone)`,
  );
  if (!withoutBank.error) {
    return (withoutBank.data ?? []).map((o) => ({ ...o, tenant: o.tenant && { ...o.tenant, ...noBank } }));
  }

  // Database without the reviews migration yet (no reviews table / contact_phone):
  // still show the orders, just without ratings and the shop's WhatsApp.
  const fallback = await query(`*, order_items(*), tenant:tenants(${tenantFields})`);
  return (fallback.data ?? []).map((o) => ({
    ...o,
    review: null,
    tenant: o.tenant && { ...o.tenant, contact_phone: null, ...noBank },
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

/**
 * All of today's (WIB) orders for a shop, earliest slot first, then orders for later
 * days (pre-orders), so the tenant can accept and finish them before their date.
 */
export async function getShopOrdersToday(tenantId: string): Promise<ShopOrder[]> {
  const day = todayInJakarta();
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const orders = () =>
    supabase
      .from("orders")
      .select("*, order_items(*), student:profiles(full_name, phone)")
      .eq("tenant_id", tenantId);
  const [{ data: today }, { data: later }] = await Promise.all([
    orders()
      .gte("slot_at", `${day}T00:00:00+07:00`)
      .lte("slot_at", `${day}T23:59:59+07:00`)
      .order("slot_at")
      .order("created_at")
      .returns<ShopOrder[]>(),
    orders()
      .gt("slot_at", `${day}T23:59:59+07:00`)
      .order("slot_at")
      .order("created_at")
      .returns<ShopOrder[]>(),
  ]);
  return withProofUrls(supabase, [...(today ?? []), ...(later ?? [])]);
}

/**
 * The WIB day an order belongs to in reports: its slot's day, or the day it was finished
 * when that came first (a pre-order handed over before its pickup date).
 */
export function reportDate(order: Pick<Order, "slot_at" | "finished_at">): string {
  const slotDay = todayInJakarta(new Date(order.slot_at));
  if (!order.finished_at) return slotDay;
  const finishedDay = todayInJakarta(new Date(order.finished_at));
  return finishedDay < slotDay ? finishedDay : slotDay;
}

/**
 * A shop's orders whose report day (see reportDate) falls between two WIB dates
 * (inclusive), oldest slot first.
 */
export async function getShopOrdersBetween(
  tenantId: string,
  fromDate: string,
  toDate: string,
): Promise<ShopOrder[]> {
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const orders = () =>
    supabase
      .from("orders")
      .select("*, order_items(*), student:profiles(full_name, phone)")
      .eq("tenant_id", tenantId);
  const [{ data: bySlot }, { data: byFinish }] = await Promise.all([
    orders()
      .gte("slot_at", `${fromDate}T00:00:00+07:00`)
      .lte("slot_at", `${toDate}T23:59:59+07:00`)
      .returns<ShopOrder[]>(),
    // finished in the range for a slot after it (pre-orders)
    orders()
      .gte("finished_at", `${fromDate}T00:00:00+07:00`)
      .lte("finished_at", `${toDate}T23:59:59+07:00`)
      .gt("slot_at", `${toDate}T23:59:59+07:00`)
      .returns<ShopOrder[]>(),
  ]);
  const all = [...(bySlot ?? []), ...(byFinish ?? [])]
    .filter((o) => {
      const day = reportDate(o);
      return day >= fromDate && day <= toDate;
    })
    .sort((a, b) => a.slot_at.localeCompare(b.slot_at));
  return withProofUrls(supabase, all);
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

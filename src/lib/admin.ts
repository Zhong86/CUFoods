// Server-side reads for /admin/monitoring. Every call goes through an admin-only database
// function (see *_admin_monitoring.sql), which re-checks the role.
import type { Fulfillment, OrderStatus, PaymentMethod, Role } from "./types";
import { createClient } from "./supabase/server";

export interface DailyCount {
  day: string;
  tenants: number;
  users: number;
  orders: number;
}

/** New shops, accounts and orders per WIB day for the last `days` days, oldest first. */
export async function getDailyCounts(days: number): Promise<DailyCount[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_daily_counts", { p_days: days });
  return (data ?? []) as DailyCount[];
}

export interface AdminTenantRow {
  id: string;
  name: string;
  slug: string;
  location: string | null;
  is_approved: boolean;
  is_active: boolean;
  owner_name: string | null;
  owner_email: string;
  order_count: number;
  created_at: string;
}

export interface AdminUserRow {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  role: Role;
  shop_name: string | null;
  order_count: number;
  created_at: string;
}

export interface AdminOrderRow {
  id: string;
  order_no: number;
  tenant_name: string;
  student_name: string | null;
  student_email: string | null;
  fulfillment: Fulfillment;
  payment_method: PaymentMethod;
  status: OrderStatus;
  is_pre_order: boolean;
  total: number;
  paid_at: string | null;
  slot_at: string;
  created_at: string;
}

/** A safety cap on one export. */
export const MAX_EXPORT_ROWS = 50_000;

/** Most rows of each list the monitoring page loads; the CSV export has everything. */
export const MONITOR_LOAD_LIMIT = 5_000;

/**
 * Every match, newest first, up to `max`. The functions return at most 100 rows a call:
 * the first call tells how many there are, then the rest are fetched in parallel.
 */
async function listAll<T>(
  fn: string,
  args: Record<string, unknown>,
  max = MAX_EXPORT_ROWS,
): Promise<{ rows: T[]; total: number }> {
  const supabase = await createClient();
  const page = async (offset: number) => {
    const { data, error } = await supabase.rpc(fn, { ...args, p_limit: 100, p_offset: offset });
    if (error) throw new Error(error.message);
    return (data ?? []) as (T & { total_count: number })[];
  };
  const first = await page(0);
  const total = first[0]?.total_count ?? 0;
  const offsets = [];
  for (let offset = 100; offset < Math.min(total, max); offset += 100) offsets.push(offset);
  const rest = await Promise.all(offsets.map(page));
  return { rows: [first, ...rest].flat().slice(0, max), total };
}

export async function exportTenants(search: string) {
  return (await listAll<AdminTenantRow>("admin_list_tenants", { p_search: search })).rows;
}

export async function exportUsers(search: string, role: Role | null) {
  return (await listAll<AdminUserRow>("admin_list_users", { p_search: search, p_role: role })).rows;
}

export async function exportOrders(search: string, status: OrderStatus | null) {
  return (await listAll<AdminOrderRow>("admin_list_orders", { p_search: search, p_status: status }))
    .rows;
}

export interface Loaded<T> {
  rows: T[];
  /** how many exist; more than rows.length when the list hit MONITOR_LOAD_LIMIT */
  total: number;
}

export interface MonitoringData {
  /** the last 30 days, oldest first (the 7-day view is its tail) */
  daily: DailyCount[];
  tenants: Loaded<AdminTenantRow>;
  users: Loaded<AdminUserRow>;
  orders: Loaded<AdminOrderRow>;
}

/** Everything /admin/monitoring shows, in one go: tabs, ranges and search then work offline. */
export async function getMonitoringData(): Promise<MonitoringData> {
  const all = { p_search: "" };
  const [daily, tenants, users, orders] = await Promise.all([
    getDailyCounts(30),
    listAll<AdminTenantRow>("admin_list_tenants", all, MONITOR_LOAD_LIMIT),
    listAll<AdminUserRow>("admin_list_users", all, MONITOR_LOAD_LIMIT),
    listAll<AdminOrderRow>("admin_list_orders", all, MONITOR_LOAD_LIMIT),
  ]);
  return { daily, tenants, users, orders };
}

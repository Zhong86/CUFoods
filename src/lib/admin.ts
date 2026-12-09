// Server-side reads for /admin/monitoring. Every call goes through an admin-only database
// function (see *_admin_monitoring.sql), which re-checks the role.
import type { Fulfillment, OrderStatus, PaymentMethod, Role } from "./types";
import { createClient } from "./supabase/server";

export const MONITOR_PAGE_SIZE = 25;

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

export interface Page<T> {
  rows: T[];
  /** all matches, across pages */
  total: number;
}

async function list<T>(fn: string, args: Record<string, unknown>, page: number): Promise<Page<T>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc(fn, {
    ...args,
    p_limit: MONITOR_PAGE_SIZE,
    p_offset: (page - 1) * MONITOR_PAGE_SIZE,
  });
  const rows = (data ?? []) as (T & { total_count: number })[];
  return { rows, total: rows[0]?.total_count ?? 0 };
}

/** A safety cap on one export. */
export const MAX_EXPORT_ROWS = 50_000;

/** Every match, fetched 100 at a time (the most one call returns), for the CSV export. */
async function listAll<T>(fn: string, args: Record<string, unknown>): Promise<T[]> {
  const supabase = await createClient();
  const all: T[] = [];
  for (let offset = 0; offset < MAX_EXPORT_ROWS; offset += 100) {
    const { data, error } = await supabase.rpc(fn, { ...args, p_limit: 100, p_offset: offset });
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as T[];
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

export function exportTenants(search: string) {
  return listAll<AdminTenantRow>("admin_list_tenants", { p_search: search });
}

export function exportUsers(search: string, role: Role | null) {
  return listAll<AdminUserRow>("admin_list_users", { p_search: search, p_role: role });
}

export function exportOrders(search: string, status: OrderStatus | null) {
  return listAll<AdminOrderRow>("admin_list_orders", { p_search: search, p_status: status });
}

export function listTenants(search: string, page: number) {
  return list<AdminTenantRow>("admin_list_tenants", { p_search: search }, page);
}

export function listUsers(search: string, role: Role | null, page: number) {
  return list<AdminUserRow>("admin_list_users", { p_search: search, p_role: role }, page);
}

export function listOrders(search: string, status: OrderStatus | null, page: number) {
  return list<AdminOrderRow>("admin_list_orders", { p_search: search, p_status: status }, page);
}

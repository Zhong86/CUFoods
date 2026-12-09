// What /admin/monitoring and its CSV export read from the URL: the tab, the graph's
// range and the table's filters. Shared so the export matches what's on screen.
import type { OrderStatus, Role } from "./types";

export const TABS = {
  tenants: { label: "Tenant", series: "tenants", unit: "toko baru", title: "Toko baru per hari" },
  users: { label: "Pengguna", series: "users", unit: "akun baru", title: "Akun baru per hari" },
  orders: { label: "Pesanan", series: "orders", unit: "pesanan", title: "Pesanan per hari" },
} as const;
export type Tab = keyof typeof TABS;

export const RANGES = [7, 30] as const;

/** Rows per page of the monitoring tables. */
export const MONITOR_PAGE_SIZE = 25;
export const ROLES: { value: Role; label: string }[] = [
  { value: "student", label: "Mahasiswa" },
  { value: "tenant", label: "Tenant" },
  { value: "admin", label: "Admin" },
];
export const STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "ready",
  "completed",
  "cancelled",
  "unclaimed",
];

export interface Params {
  tab: Tab;
  range: (typeof RANGES)[number];
  q: string;
  page: number;
  role: Role | null;
  status: OrderStatus | null;
}

export function readParams(raw: Record<string, string | string[] | undefined>): Params {
  const one = (key: string) => (typeof raw[key] === "string" ? (raw[key] as string) : "");
  const tab = one("tab") in TABS ? (one("tab") as Tab) : "tenants";
  return {
    tab,
    range: one("range") === "7" ? 7 : 30,
    q: one("q").trim().slice(0, 100),
    page: Math.max(1, Number.parseInt(one("page"), 10) || 1),
    role: ROLES.some((r) => r.value === one("role")) ? (one("role") as Role) : null,
    status: STATUSES.includes(one("status") as OrderStatus) ? (one("status") as OrderStatus) : null,
  };
}

/** The tab, range and filters as a query string (without the page). */
export function monitoringQuery(p: Params): URLSearchParams {
  const query = new URLSearchParams({ tab: p.tab, range: String(p.range) });
  if (p.q) query.set("q", p.q);
  if (p.role) query.set("role", p.role);
  if (p.status) query.set("status", p.status);
  return query;
}

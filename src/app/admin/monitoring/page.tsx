import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Search } from "lucide-react";
import { DeleteAccountButton } from "@/components/admin/delete-account-button";
import { DeleteTenantButton } from "@/components/admin/delete-tenant-button";
import { LineChart } from "@/components/admin/line-chart";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { requireRole } from "@/lib/auth";
import {
  MONITOR_PAGE_SIZE,
  getDailyCounts,
  listOrders,
  listTenants,
  listUsers,
  type AdminOrderRow,
  type AdminTenantRow,
  type AdminUserRow,
} from "@/lib/admin";
import { formatPrice } from "@/lib/format";
import { PAYMENT_LABEL, STATUS_LABEL } from "@/lib/order-status";
import { FULFILLMENT_OPTIONS, TIME_ZONE } from "@/lib/scheduling";
import type { OrderStatus, Role } from "@/lib/types";

const TABS = {
  tenants: { label: "Tenant", series: "tenants", unit: "toko baru", title: "Toko baru per hari" },
  users: { label: "Pengguna", series: "users", unit: "akun baru", title: "Akun baru per hari" },
  orders: { label: "Pesanan", series: "orders", unit: "pesanan", title: "Pesanan per hari" },
} as const;
type Tab = keyof typeof TABS;

const RANGES = [7, 30] as const;
const ROLES: { value: Role; label: string }[] = [
  { value: "student", label: "Mahasiswa" },
  { value: "tenant", label: "Tenant" },
  { value: "admin", label: "Admin" },
];
const STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "ready",
  "completed",
  "cancelled",
  "unclaimed",
];

interface Params {
  tab: Tab;
  range: (typeof RANGES)[number];
  q: string;
  page: number;
  role: Role | null;
  status: OrderStatus | null;
}

function readParams(raw: Record<string, string | string[] | undefined>): Params {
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

/** This page's URL with some params changed; switching tab drops the tab's own filters. */
function href(p: Params, change: Partial<Params>): string {
  const next = { ...p, ...change };
  const query = new URLSearchParams({ tab: next.tab, range: String(next.range) });
  if (next.q) query.set("q", next.q);
  if (next.page > 1) query.set("page", String(next.page));
  if (next.role) query.set("role", next.role);
  if (next.status) query.set("status", next.status);
  return `/admin/monitoring?${query}`;
}

const dateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const when = (iso: string) => dateTime.format(new Date(iso));

export default function MonitoringPage({ searchParams }: PageProps<"/admin/monitoring">) {
  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl">Monitoring</h1>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Monitoring searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Monitoring({ searchParams }: Pick<PageProps<"/admin/monitoring">, "searchParams">) {
  const user = await requireRole(["admin"], "/admin/monitoring");
  const p = readParams(await searchParams);
  const tab = TABS[p.tab];

  const [counts, list] = await Promise.all([
    getDailyCounts(p.range),
    p.tab === "tenants"
      ? listTenants(p.q, p.page)
      : p.tab === "users"
        ? listUsers(p.q, p.role, p.page)
        : listOrders(p.q, p.status, p.page),
  ]);
  const points = counts.map((c) => ({ day: c.day, value: c[tab.series] }));
  const inRange = points.reduce((n, pt) => n + pt.value, 0);
  const pages = Math.max(1, Math.ceil(list.total / MONITOR_PAGE_SIZE));

  return (
    <>
      {/* filters scope everything below: tab, then the date range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-xl bg-white p-1 shadow-sm" aria-label="Data">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <Link
              key={t}
              href={href(p, { tab: t, q: "", page: 1, role: null, status: null })}
              aria-current={t === p.tab ? "page" : undefined}
              className={clsx(
                "rounded-lg px-3 py-1.5 text-sm font-medium",
                t === p.tab ? "bg-brand-500 text-white" : "text-muted hover:text-ink",
              )}
            >
              {TABS[t].label}
            </Link>
          ))}
        </nav>
        <div className="flex gap-1 rounded-xl bg-white p-1 text-sm shadow-sm">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={href(p, { range: r })}
              aria-current={r === p.range ? "true" : undefined}
              className={clsx(
                "rounded-lg px-3 py-1.5 font-medium",
                r === p.range ? "bg-ink text-white" : "text-muted hover:text-ink",
              )}
            >
              {r} hari
            </Link>
          ))}
        </div>
      </div>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{tab.title}</h2>
          <p className="text-sm text-muted">
            <b className="text-ink tabular-nums">{inRange}</b> dalam {p.range} hari terakhir
          </p>
        </div>
        <LineChart points={points} unit={tab.unit} />
      </section>

      <section className="card space-y-3 p-4">
        <form method="get" action="/admin/monitoring" className="flex flex-wrap gap-2">
          <input type="hidden" name="tab" value={p.tab} />
          <input type="hidden" name="range" value={p.range} />
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">Cari</span>
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              name="q"
              defaultValue={p.q}
              placeholder={
                p.tab === "tenants"
                  ? "Cari nama toko, lokasi, pemilik atau email"
                  : p.tab === "users"
                    ? "Cari nama, email atau nomor HP"
                    : "Cari no. pesanan, toko, nama atau email pembeli"
              }
              className="input pl-9"
            />
          </label>
          {p.tab === "users" && (
            <select name="role" defaultValue={p.role ?? ""} className="input w-auto">
              <option value="">Semua peran</option>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
          {p.tab === "orders" && (
            <select name="status" defaultValue={p.status ?? ""} className="input w-auto">
              <option value="">Semua status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
          <button
            type="submit"
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600"
          >
            Cari
          </button>
        </form>

        <p className="text-xs text-muted">
          {list.total} hasil
          {list.total > MONITOR_PAGE_SIZE && ` · halaman ${p.page} dari ${pages}`}
        </p>

        <div className="-mx-4 overflow-x-auto">
          {p.tab === "tenants" && <TenantTable rows={list.rows as AdminTenantRow[]} />}
          {p.tab === "users" && (
            <UserTable rows={list.rows as AdminUserRow[]} currentUserId={user.id} />
          )}
          {p.tab === "orders" && <OrderTable rows={list.rows as AdminOrderRow[]} />}
        </div>

        {pages > 1 && (
          <nav className="flex justify-between text-sm" aria-label="Halaman">
            {p.page > 1 ? (
              <Link href={href(p, { page: p.page - 1 })} className="text-brand-600 hover:underline">
                ← Sebelumnya
              </Link>
            ) : (
              <span />
            )}
            {p.page < pages && (
              <Link href={href(p, { page: p.page + 1 })} className="text-brand-600 hover:underline">
                Berikutnya →
              </Link>
            )}
          </nav>
        )}
      </section>
    </>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <table className="w-full min-w-[720px] text-left text-sm">
      <thead className="border-b border-line text-xs text-muted">
        <tr>
          {head.map((h) => (
            <th key={h} className="px-4 py-2 font-medium whitespace-nowrap">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  );
}

function Empty({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-8 text-center text-muted">
        Tidak ada data.
      </td>
    </tr>
  );
}

function TenantTable({ rows }: { rows: AdminTenantRow[] }) {
  return (
    <Table head={["Toko", "Pemilik", "Status", "Pesanan", "Dibuat", ""]}>
      {rows.length === 0 && <Empty cols={6} />}
      {rows.map((t) => (
        <tr key={t.id} className="align-top">
          <td className="px-4 py-2">
            <Link href={`/tenants/${t.slug}`} className="font-medium hover:text-brand-600">
              {t.name}
            </Link>
            {t.location && <p className="text-xs text-muted">{t.location}</p>}
          </td>
          <td className="px-4 py-2">
            {t.owner_name ?? "—"}
            <p className="text-xs text-muted">{t.owner_email}</p>
          </td>
          <td className="px-4 py-2 text-xs whitespace-nowrap">
            {!t.is_approved ? "Menunggu persetujuan" : t.is_active ? "Buka" : "Tutup"}
          </td>
          <td className="px-4 py-2 tabular-nums">{t.order_count}</td>
          <td className="px-4 py-2 text-xs whitespace-nowrap text-muted">{when(t.created_at)}</td>
          <td className="px-4 py-2">
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Link
                href={`/admin/tenants/${t.id}`}
                className="text-sm text-brand-600 hover:underline"
              >
                Kelola
              </Link>
              <DeleteTenantButton tenantId={t.id} name={t.name} />
            </div>
          </td>
        </tr>
      ))}
    </Table>
  );
}

function UserTable({ rows, currentUserId }: { rows: AdminUserRow[]; currentUserId: string }) {
  return (
    <Table head={["Nama", "Email", "No. HP", "Peran", "Pesanan", "Daftar", ""]}>
      {rows.length === 0 && <Empty cols={7} />}
      {rows.map((u) => (
        <tr key={u.id} className="align-top">
          <td className="px-4 py-2 font-medium">{u.full_name ?? "—"}</td>
          <td className="px-4 py-2">{u.email}</td>
          <td className="px-4 py-2 whitespace-nowrap">{u.phone ?? "—"}</td>
          <td className="px-4 py-2 text-xs">
            {ROLES.find((r) => r.value === u.role)?.label}
            {u.shop_name && <p className="text-muted">{u.shop_name}</p>}
          </td>
          <td className="px-4 py-2 tabular-nums">{u.order_count}</td>
          <td className="px-4 py-2 text-xs whitespace-nowrap text-muted">{when(u.created_at)}</td>
          <td className="px-4 py-2">
            {/* admins (yourself included) can't be deleted from here */}
            {u.role !== "admin" && u.id !== currentUserId && (
              <div className="flex flex-wrap justify-end">
                <DeleteAccountButton
                  userId={u.id}
                  name={u.full_name || u.email}
                  shopName={u.shop_name}
                  orderCount={u.order_count}
                />
              </div>
            )}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function OrderTable({ rows }: { rows: AdminOrderRow[] }) {
  return (
    <Table head={["No.", "Toko", "Pembeli", "Pilihan", "Bayar", "Total", "Status", "Dibuat"]}>
      {rows.length === 0 && <Empty cols={8} />}
      {rows.map((o) => (
        <tr key={o.id} className="align-top">
          <td className="px-4 py-2 font-semibold tabular-nums">
            #{o.order_no}
            {o.is_pre_order && (
              <span className="ml-1 rounded bg-brand-100 px-1 text-[11px] text-brand-700">PO</span>
            )}
          </td>
          <td className="px-4 py-2">{o.tenant_name}</td>
          <td className="px-4 py-2">
            {o.student_name ?? "—"}
            {o.student_email && <p className="text-xs text-muted">{o.student_email}</p>}
          </td>
          <td className="px-4 py-2 text-xs whitespace-nowrap">
            {FULFILLMENT_OPTIONS.find((f) => f.value === o.fulfillment)?.label}
            <p className="text-muted">untuk {when(o.slot_at)}</p>
          </td>
          <td className="px-4 py-2 text-xs whitespace-nowrap">
            {PAYMENT_LABEL[o.payment_method]}
            {o.payment_method !== "cash" && (
              <p className="text-muted">{o.paid_at ? "bukti masuk" : "belum dibayar"}</p>
            )}
          </td>
          <td className="px-4 py-2 tabular-nums whitespace-nowrap">{formatPrice(o.total)}</td>
          <td className="px-4 py-2">
            <OrderStatusBadge status={o.status} />
          </td>
          <td className="px-4 py-2 text-xs whitespace-nowrap text-muted">{when(o.created_at)}</td>
        </tr>
      ))}
    </Table>
  );
}

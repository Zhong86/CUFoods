"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Download, Search } from "lucide-react";
import type {
  AdminOrderRow,
  AdminTenantRow,
  AdminUserRow,
  Loaded,
  MonitoringData,
} from "@/lib/admin";
import { formatPrice } from "@/lib/format";
import {
  MONITOR_PAGE_SIZE,
  RANGES,
  ROLES,
  STATUSES,
  TABS,
  monitoringQuery,
  type Params,
  type Tab,
} from "@/lib/monitoring-params";
import { PAYMENT_LABEL, STATUS_LABEL } from "@/lib/order-status";
import { FULFILLMENT_OPTIONS, TIME_ZONE } from "@/lib/scheduling";
import { OrderStatusBadge } from "../order-status-badge";
import { DeleteAccountButton } from "./delete-account-button";
import { DeleteTenantButton } from "./delete-tenant-button";
import { LineChart } from "./line-chart";

const dateTime = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const when = (iso: string) => dateTime.format(new Date(iso));

const has = (value: string | null, q: string) => (value ?? "").toLowerCase().includes(q);

// the same matches as the admin_list_* functions (and so the CSV export)
function matchTenant(t: AdminTenantRow, q: string) {
  return has(t.name, q) || has(t.location, q) || has(t.owner_name, q) || has(t.owner_email, q);
}
function matchUser(u: AdminUserRow, q: string) {
  return has(u.email, q) || has(u.full_name, q) || has(u.phone, q);
}
function matchOrder(o: AdminOrderRow, q: string) {
  return (
    has(o.tenant_name, q) ||
    has(o.student_name, q) ||
    has(o.student_email, q) ||
    String(o.order_no) === q
  );
}

/**
 * /admin/monitoring, on data loaded once with the page: switching tab or range,
 * searching, filtering and paging all happen here without asking the server again.
 * The URL follows along, so a reload or a shared link opens the same view.
 */
export function MonitoringView({
  data,
  initial,
  currentUserId,
}: {
  data: MonitoringData;
  initial: Params;
  currentUserId: string;
}) {
  const [p, setP] = useState<Params>(initial);
  const set = (change: Partial<Params>) => setP((prev) => ({ ...prev, ...change }));

  useEffect(() => {
    const query = monitoringQuery(p);
    if (p.page > 1) query.set("page", String(p.page));
    window.history.replaceState(null, "", `/admin/monitoring?${query}`);
  }, [p]);

  const tab = TABS[p.tab];
  const points = data.daily.slice(-p.range).map((d) => ({ day: d.day, value: d[tab.series] }));
  const inRange = points.reduce((n, pt) => n + pt.value, 0);

  const q = p.q.trim().toLowerCase();
  const list: Loaded<AdminTenantRow | AdminUserRow | AdminOrderRow> = data[p.tab];
  const matches = useMemo(() => {
    if (p.tab === "tenants") return data.tenants.rows.filter((t) => matchTenant(t, q));
    if (p.tab === "users") {
      return data.users.rows.filter((u) => (!p.role || u.role === p.role) && matchUser(u, q));
    }
    return data.orders.rows.filter((o) => (!p.status || o.status === p.status) && matchOrder(o, q));
  }, [data, p.tab, p.role, p.status, q]);
  const pages = Math.max(1, Math.ceil(matches.length / MONITOR_PAGE_SIZE));
  const page = Math.min(p.page, pages);
  const rows = matches.slice((page - 1) * MONITOR_PAGE_SIZE, page * MONITOR_PAGE_SIZE);
  const partial = list.total > list.rows.length;
  // the export follows the tab, range, search and filters on screen
  const exportHref = `/admin/monitoring/export?${monitoringQuery(p)}`;

  return (
    <>
      {/* filters scope everything below: tab, then the date range */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-xl bg-white p-1 shadow-sm" aria-label="Data">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => set({ tab: t, q: "", page: 1, role: null, status: null })}
              aria-current={t === p.tab ? "page" : undefined}
              className={clsx(
                "rounded-lg px-3 py-1.5 text-sm font-medium",
                t === p.tab ? "bg-brand-500 text-white" : "text-muted hover:text-ink",
              )}
            >
              {TABS[t].label}
              <span className="ml-1 text-xs opacity-70 tabular-nums">{data[t].total}</span>
            </button>
          ))}
        </nav>
        <div className="flex gap-1 rounded-xl bg-white p-1 text-sm shadow-sm">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => set({ range: r })}
              aria-pressed={r === p.range}
              className={clsx(
                "rounded-lg px-3 py-1.5 font-medium",
                r === p.range ? "bg-ink text-white" : "text-muted hover:text-ink",
              )}
            >
              {r} hari
            </button>
          ))}
        </div>
      </div>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">{tab.title}</h2>
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted">
              <b className="text-ink tabular-nums">{inRange}</b> dalam {p.range} hari terakhir
            </p>
            <CsvLink href={`${exportHref}&kind=daily`} title="Unduh jumlah per hari (CSV)" />
          </div>
        </div>
        <LineChart points={points} unit={tab.unit} />
      </section>

      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">Cari</span>
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={p.q}
              onChange={(e) => set({ q: e.target.value.slice(0, 100), page: 1 })}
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
            <select
              value={p.role ?? ""}
              onChange={(e) => set({ role: (e.target.value || null) as Params["role"], page: 1 })}
              className="input w-auto"
            >
              <option value="">Semua peran</option>
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          )}
          {p.tab === "orders" && (
            <select
              value={p.status ?? ""}
              onChange={(e) =>
                set({ status: (e.target.value || null) as Params["status"], page: 1 })
              }
              className="input w-auto"
            >
              <option value="">Semua status</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted">
            {matches.length} hasil
            {matches.length > MONITOR_PAGE_SIZE && ` · halaman ${page} dari ${pages}`}
            {partial &&
              ` · dari ${list.rows.length} terbaru (total ${list.total}; CSV berisi semuanya)`}
          </p>
          {matches.length > 0 && (
            <CsvLink href={exportHref} title="Unduh semua baris yang cocok (CSV)" />
          )}
        </div>

        <div className="-mx-4 overflow-x-auto">
          {p.tab === "tenants" && <TenantTable rows={rows as AdminTenantRow[]} />}
          {p.tab === "users" && (
            <UserTable rows={rows as AdminUserRow[]} currentUserId={currentUserId} />
          )}
          {p.tab === "orders" && <OrderTable rows={rows as AdminOrderRow[]} />}
        </div>

        {pages > 1 && (
          <nav className="flex justify-between text-sm" aria-label="Halaman">
            {page > 1 ? (
              <button
                type="button"
                onClick={() => set({ page: page - 1 })}
                className="text-brand-600 hover:underline"
              >
                ← Sebelumnya
              </button>
            ) : (
              <span />
            )}
            {page < pages && (
              <button
                type="button"
                onClick={() => set({ page: page + 1 })}
                className="text-brand-600 hover:underline"
              >
                Berikutnya →
              </button>
            )}
          </nav>
        )}
      </section>
    </>
  );
}

/** A file download, not a page: a plain link with `download`. */
function CsvLink({ href, title }: { href: string; title: string }) {
  return (
    <a
      href={href}
      download
      title={title}
      className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs font-medium text-muted hover:border-brand-500 hover:text-ink"
    >
      <Download className="size-3.5" /> CSV
    </a>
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

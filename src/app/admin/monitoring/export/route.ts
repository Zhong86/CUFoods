import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { exportOrders, exportTenants, exportUsers, getDailyCounts } from "@/lib/admin";
import { csvResponse, toCsv } from "@/lib/csv";
import { readParams } from "@/lib/monitoring-params";
import { PAYMENT_LABEL, STATUS_LABEL } from "@/lib/order-status";
import { FULFILLMENT_OPTIONS, TIME_ZONE, todayInJakarta } from "@/lib/scheduling";

// "2026-12-09 14:30" in WIB: sorts as text and reads as a date in spreadsheets
const stamp = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const at = (iso: string | null) => (iso ? stamp.format(new Date(iso)) : "");

const ROLE_LABEL = { student: "Mahasiswa", tenant: "Tenant", admin: "Admin" } as const;

/**
 * GET /admin/monitoring/export: what the monitoring page shows, as CSV.
 *   ?kind=daily  the graph: new shops, accounts and orders per day for the range
 *   otherwise    every row of the tab that matches the search and filters (not only the page)
 * The list functions re-check the admin role in the database.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") return new Response("Forbidden", { status: 403 });

  const p = readParams(Object.fromEntries(request.nextUrl.searchParams));
  const today = todayInJakarta();

  if (request.nextUrl.searchParams.get("kind") === "daily") {
    const days = await getDailyCounts(p.range);
    return csvResponse(
      toCsv(
        ["Tanggal", "Toko baru", "Akun baru", "Pesanan"],
        days.map((d) => [d.day, d.tenants, d.users, d.orders]),
      ),
      `cufoods-harian-${p.range}hari-${today}.csv`,
    );
  }

  if (p.tab === "tenants") {
    const rows = await exportTenants(p.q);
    return csvResponse(
      toCsv(
        ["Toko", "Link", "Lokasi", "Status", "Pemilik", "Email pemilik", "Pesanan", "Dibuat"],
        rows.map((t) => [
          t.name,
          t.slug,
          t.location,
          !t.is_approved ? "Menunggu persetujuan" : t.is_active ? "Buka" : "Tutup",
          t.owner_name,
          t.owner_email,
          t.order_count,
          at(t.created_at),
        ]),
      ),
      `cufoods-tenant-${today}.csv`,
    );
  }

  if (p.tab === "users") {
    const rows = await exportUsers(p.q, p.role);
    return csvResponse(
      toCsv(
        ["Nama", "Email", "No. HP", "Peran", "Toko", "Pesanan", "Daftar"],
        rows.map((u) => [
          u.full_name,
          u.email,
          u.phone,
          ROLE_LABEL[u.role],
          u.shop_name,
          u.order_count,
          at(u.created_at),
        ]),
      ),
      `cufoods-pengguna-${today}.csv`,
    );
  }

  const rows = await exportOrders(p.q, p.status);
  return csvResponse(
    toCsv(
      [
        "No.",
        "Pre-order",
        "Toko",
        "Pembeli",
        "Email pembeli",
        "Pilihan",
        "Untuk",
        "Bayar",
        "Bukti bayar",
        "Total (Rp)",
        "Status",
        "Dibuat",
      ],
      rows.map((o) => [
        o.order_no,
        o.is_pre_order ? "Ya" : "",
        o.tenant_name,
        o.student_name,
        o.student_email,
        FULFILLMENT_OPTIONS.find((f) => f.value === o.fulfillment)?.label,
        at(o.slot_at),
        PAYMENT_LABEL[o.payment_method],
        o.payment_method === "cash" ? "" : at(o.paid_at) || "Belum",
        o.total,
        STATUS_LABEL[o.status],
        at(o.created_at),
      ]),
    ),
    `cufoods-pesanan-${today}.csv`,
  );
}

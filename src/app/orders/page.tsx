import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { EnableNotifications } from "@/components/order-notifier";
import { LiveOrders } from "@/components/live-orders";
import { OrderCard } from "@/components/order-card";
import { requireUser } from "@/lib/auth";
import { getMyActiveOrders, getMyOrderHistory, type HistoryFilter } from "@/lib/orders";

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Batal / tidak diambil" },
];

// full width like the home page; two cards a row keeps each one readable
const GRID = "grid items-start gap-3 lg:grid-cols-2";

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl">Pesanan saya</h1>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Orders({ searchParams }: Pick<PageProps<"/orders">, "searchParams">) {
  const user = await requireUser("/orders");
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.value === params.status)?.value ?? "all";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);
  const placed = typeof params.placed === "string" ? params.placed : undefined;
  const [active, { orders: past, hasMore }] = await Promise.all([
    // orders still in progress sit above the history, on its first page only
    page === 1 ? getMyActiveOrders(user.id) : [],
    getMyOrderHistory(user.id, page, filter),
  ]);

  const href = (next: { status?: HistoryFilter; page?: number }) => {
    const query = new URLSearchParams();
    const status = next.status ?? filter;
    if (status !== "all") query.set("status", status);
    if ((next.page ?? 1) > 1) query.set("page", String(next.page));
    const qs = query.toString();
    return `/orders${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      {/* refreshes the page when an order changes; no badge needed */}
      <LiveOrders filter={`student_id=eq.${user.id}`} />

      {active.length > 0 && <EnableNotifications />}

      {placed && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          <CheckCircle2 className="size-5 shrink-0" />
          {params.pay === "now"
            ? "Pre-order dibuat! Bayar dan unggah bukti bayar dalam 30 menit, lalu tenant akan menerimanya."
            : params.pay
              ? "Pesanan dibuat! Tunggu tenant menerimanya dulu, lalu bayar dan unggah bukti bayar dari halaman ini."
              : "Pesanan dibuat! Tenant akan segera mengonfirmasi."}
        </p>
      )}

      {active.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-semibold">Sedang berjalan</h2>
          <div className={GRID}>
            {active.map((o) => (
              <OrderCard key={o.id} order={o} highlight={o.id === placed} />
            ))}
          </div>
        </section>
      )}

      <section className="space-y-3">
        {active.length > 0 && <h2 className="font-semibold">Riwayat</h2>}
        <nav className="flex flex-wrap gap-2" aria-label="Saring riwayat">
          {FILTERS.map((f) => (
            <Link
              key={f.value}
              href={href({ status: f.value })}
              aria-current={f.value === filter ? "page" : undefined}
              className={clsx(
                "rounded-full border px-3 py-1 text-sm",
                f.value === filter
                  ? "border-brand-500 bg-brand-50 font-medium text-brand-700"
                  : "border-line text-muted hover:border-brand-500",
              )}
            >
              {f.label}
            </Link>
          ))}
        </nav>

        {past.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-muted">
              {page > 1
                ? "Tidak ada pesanan lagi."
                : filter === "all"
                  ? "Kamu belum pernah memesan."
                  : "Belum ada pesanan di sini."}
            </p>
            <Link href="/" className="mt-3 inline-block text-brand-600 hover:underline">
              Cari makanan
            </Link>
          </div>
        ) : (
          <div className={GRID}>
            {past.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        )}
      </section>

      {(page > 1 || hasMore) && (
        <nav className="flex items-center justify-between text-sm" aria-label="Halaman">
          {page > 1 ? (
            <Link href={href({ page: page - 1 })} className="inline-flex items-center text-brand-600 hover:underline">
              <ChevronLeft className="size-4" /> Lebih baru
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted">Halaman {page}</span>
          {hasMore ? (
            <Link href={href({ page: page + 1 })} className="inline-flex items-center text-brand-600 hover:underline">
              Lebih lama <ChevronRight className="size-4" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}

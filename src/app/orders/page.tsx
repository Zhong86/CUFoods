import { Suspense } from "react";
import Link from "next/link";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { EnableNotifications } from "@/components/order-notifier";
import { LiveOrders } from "@/components/live-orders";
import { OrderCard } from "@/components/order-card";
import { requireUser } from "@/lib/auth";
import { getMyActiveOrders, getMyOrderHistory } from "@/lib/orders";

/** finished orders shown under the active ones; the rest are on /orders/history */
const RECENT = 3;

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Orders searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Orders({ searchParams }: Pick<PageProps<"/orders">, "searchParams">) {
  const user = await requireUser("/orders");
  const [active, { orders: past, hasMore }, { placed, pay }] = await Promise.all([
    getMyActiveOrders(user.id),
    getMyOrderHistory(user.id, 1, "all", RECENT),
    searchParams,
  ]);

  return (
    <>
      <div className="flex items-end justify-between">
        <h1 className="font-display text-3xl">Pesanan saya</h1>
        <LiveOrders filter={`student_id=eq.${user.id}`} />
      </div>

      {active.length > 0 && <EnableNotifications />}

      {placed && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          <CheckCircle2 className="size-5 shrink-0" />
          {pay
            ? "Pesanan dibuat! Selesaikan pembayaran QRIS, lalu simpan bukti bayarmu."
            : "Pesanan dibuat! Tenant akan segera mengonfirmasi."}
        </p>
      )}

      {active.length === 0 && past.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-muted">Kamu belum pernah memesan.</p>
          <Link href="/" className="mt-3 inline-block text-brand-600 hover:underline">
            Cari makanan
          </Link>
        </div>
      ) : (
        <>
          {active.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold">Aktif</h2>
              {active.map((o) => (
                <OrderCard
                  key={o.id}
                  order={o}
                  highlight={o.id === placed}
                  openPayment={o.id === placed && Boolean(pay)}
                />
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold text-muted">Terakhir dipesan</h2>
                {hasMore && (
                  <Link
                    href="/orders/history"
                    className="inline-flex items-center text-sm text-brand-600 hover:underline"
                  >
                    Lihat semua riwayat <ChevronRight className="size-4" />
                  </Link>
                )}
              </div>
              {past.map((o) => (
                <OrderCard key={o.id} order={o} />
              ))}
            </section>
          )}
        </>
      )}
    </>
  );
}

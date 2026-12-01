import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { OrderCard } from "@/components/order-card";
import { requireUser } from "@/lib/auth";
import { getMyOrderHistory, type HistoryFilter } from "@/lib/orders";

const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "Semua" },
  { value: "completed", label: "Selesai" },
  { value: "cancelled", label: "Batal / tidak diambil" },
];

export default function OrderHistoryPage({ searchParams }: PageProps<"/orders/history">) {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <Link href="/orders" className="inline-flex items-center text-sm text-muted hover:text-ink">
          <ChevronLeft className="size-4" /> Pesanan saya
        </Link>
        <h1 className="font-display text-3xl">Riwayat pesanan</h1>
      </div>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <History searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function History({ searchParams }: Pick<PageProps<"/orders/history">, "searchParams">) {
  const user = await requireUser("/orders/history");
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.value === params.status)?.value ?? "all";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);
  const { orders, hasMore } = await getMyOrderHistory(user.id, page, filter);

  const href = (next: { status?: HistoryFilter; page?: number }) => {
    const query = new URLSearchParams();
    const status = next.status ?? filter;
    if (status !== "all") query.set("status", status);
    if ((next.page ?? 1) > 1) query.set("page", String(next.page));
    const qs = query.toString();
    return `/orders/history${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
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

      {orders.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-muted">
            {page > 1 ? "Tidak ada pesanan lagi." : "Belum ada pesanan di sini."}
          </p>
          <Link href="/" className="mt-3 inline-block text-brand-600 hover:underline">
            Cari makanan
          </Link>
        </div>
      ) : (
        <section className="space-y-3">
          {orders.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </section>
      )}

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

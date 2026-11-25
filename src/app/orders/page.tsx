import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { CheckCircle2 } from "lucide-react";
import { CancelOrderButton } from "@/components/cancel-order-button";
import { LiveOrders } from "@/components/live-orders";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { requireUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { PROGRESS, isActive } from "@/lib/order-status";
import { getMyOrders, type StudentOrder } from "@/lib/orders";
import { FULFILLMENT_OPTIONS, TIME_ZONE, minutesInJakarta, formatSlot, todayInJakarta } from "@/lib/scheduling";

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
  const [orders, { placed }] = await Promise.all([getMyOrders(user.id), searchParams]);
  const active = orders.filter((o) => isActive(o.status));
  const past = orders.filter((o) => !isActive(o.status));

  return (
    <>
      <div className="flex items-end justify-between">
        <h1 className="font-display text-3xl">Pesanan saya</h1>
        <LiveOrders filter={`student_id=eq.${user.id}`} />
      </div>

      {placed && (
        <p role="status" className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          <CheckCircle2 className="size-5 shrink-0" />
          Pesanan dibuat! Tenant akan segera mengonfirmasi.
        </p>
      )}

      {orders.length === 0 ? (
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
                <OrderCard key={o.id} order={o} highlight={o.id === placed} />
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-semibold text-muted">Riwayat pesanan</h2>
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

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

function OrderCard({ order, highlight }: { order: StudentOrder; highlight?: boolean }) {
  const slot = new Date(order.slot_at);
  const isToday = todayInJakarta(slot) === todayInJakarta();
  const when = `${isToday ? "Hari ini" : dateFormat.format(slot)}, ${formatSlot(minutesInJakarta(slot))} WIB`;
  const option = FULFILLMENT_OPTIONS.find((f) => f.value === order.fulfillment)?.label;
  const step = PROGRESS.indexOf(order.status);

  return (
    <article className={clsx("card space-y-3 p-4", highlight && "ring-2 ring-green-500")}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {order.tenant ? (
            <Link href={`/tenants/${order.tenant.slug}`} className="font-semibold hover:text-brand-600">
              {order.tenant.name}
            </Link>
          ) : (
            <p className="font-semibold">Toko</p>
          )}
          <p className="text-sm text-muted">
            {option} · {when}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {isActive(order.status) && (
        <ol className="flex gap-1" aria-label="Progres pesanan">
          {PROGRESS.slice(0, -1).map((s, i) => (
            <li
              key={s}
              className={clsx("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand-500" : "bg-zinc-100")}
            />
          ))}
        </ol>
      )}

      <ul className="text-sm">
        {order.order_items.map((item) => (
          <li key={item.menu_item_id} className="flex justify-between">
            <span>
              {item.name} × {item.quantity}
            </span>
            <span className="tabular-nums text-muted">{formatPrice(item.unit_price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <div className="flex items-end justify-between gap-3 border-t border-line pt-3 text-sm">
        <div className="min-w-0 text-muted">
          {order.delivery_address && <p className="truncate">Antar ke: {order.delivery_address}</p>}
          {order.notes && <p className="truncate">Catatan: {order.notes}</p>}
          <p className="font-semibold text-ink">Total {formatPrice(order.total)}</p>
        </div>
        {order.status === "pending" && <CancelOrderButton orderId={order.id} />}
      </div>
    </article>
  );
}

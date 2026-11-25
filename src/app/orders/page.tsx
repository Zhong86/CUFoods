import { Suspense } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Banknote, CheckCircle2, QrCode } from "lucide-react";
import { CancelOrderButton } from "@/components/cancel-order-button";
import { PayQris } from "@/components/pay-qris";
import { EnableNotifications } from "@/components/order-notifier";
import { PickupInfo } from "@/components/pickup-info";
import { ReviewForm } from "@/components/reviews/review-form";
import { LiveOrders } from "@/components/live-orders";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { requireUser } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { PROGRESS, acceptDeadline, isActive } from "@/lib/order-status";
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
  const [orders, { placed, pay }] = await Promise.all([getMyOrders(user.id), searchParams]);
  const active = orders.filter((o) => isActive(o.status));
  const past = orders.filter((o) => !isActive(o.status));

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

function OrderCard({
  order,
  highlight,
  openPayment,
}: {
  order: StudentOrder;
  highlight?: boolean;
  /** open the QRIS popup right away (just after checkout) */
  openPayment?: boolean;
}) {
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
            <b className="text-ink">#{order.order_no}</b> · {option} · {when}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {order.status === "pending" && (
        <p className="text-xs text-muted">
          Menunggu tenant menerima. Jika belum diterima pukul{" "}
          {timeFormat.format(acceptDeadline(order))}, pesanan batal otomatis.
        </p>
      )}
      {order.cancel_reason === "not_accepted" && (
        <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          Dibatalkan otomatis karena tenant tidak menerima pesanan tepat waktu.
        </p>
      )}
      {order.status === "unclaimed" && (
        <p className="rounded-lg bg-zinc-100 p-2 text-xs text-zinc-700">
          Tenant menandai pesanan ini tidak diambil.
        </p>
      )}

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

      {isActive(order.status) && <PickupInfo order={order} />}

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

      <Payment order={order} autoOpen={openPayment} />

      {order.status === "completed" && order.tenant && (
        <ReviewForm orderId={order.id} shopName={order.tenant.name} existing={order.review} />
      )}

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

const timeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

function Payment({ order, autoOpen }: { order: StudentOrder; autoOpen?: boolean }) {
  if (order.payment_method === "cash") {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-surface p-2 text-sm text-muted">
        <Banknote className="size-4 shrink-0" /> Tunai · bayar ke tenant saat menerima pesanan
      </p>
    );
  }
  if (order.paid_at) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-green-50 p-2 text-sm text-green-800">
        <CheckCircle2 className="size-4 shrink-0" />
        QRIS · kamu tandai sudah bayar pukul {timeFormat.format(new Date(order.paid_at))}. Simpan
        bukti bayarmu.
      </p>
    );
  }
  if (order.status === "cancelled") return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
      <span className="flex items-center gap-2">
        <QrCode className="size-4 shrink-0" /> QRIS · belum dibayar
      </span>
      {order.tenant?.qris_image_url ? (
        <PayQris
          orderId={order.id}
          shopName={order.tenant.name}
          qrUrl={order.tenant.qris_image_url}
          total={order.total}
          autoOpen={autoOpen}
        />
      ) : (
        <span className="text-xs">QR toko tidak tersedia, bayar langsung ke tenant.</span>
      )}
    </div>
  );
}

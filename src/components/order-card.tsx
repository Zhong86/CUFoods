import Link from "next/link";
import clsx from "clsx";
import { Banknote, CheckCircle2, Landmark, QrCode } from "lucide-react";
import { CancelOrderButton } from "@/components/cancel-order-button";
import { ConfirmReceivedButton, ReportIssue } from "@/components/order-receipt";
import { PayOnline } from "@/components/pay-online";
import { PickupInfo } from "@/components/pickup-info";
import { ReorderButton } from "@/components/reorder-button";
import { ReviewForm } from "@/components/reviews/review-form";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { formatPrice } from "@/lib/format";
import {
  PAYMENT_LABEL,
  PAY_WITHIN_MINUTES,
  PROGRESS,
  acceptDeadline,
  awaitingPayment,
  canConfirmReceived,
  canReportIssue,
  isActive,
  payDeadline,
} from "@/lib/order-status";
import type { StudentOrder } from "@/lib/orders";
import { FULFILLMENT_OPTIONS, TIME_ZONE, minutesInJakarta, formatSlot, todayInJakarta } from "@/lib/scheduling";
import { whatsappUrl } from "@/lib/whatsapp";

// One of the student's orders, on /orders.

const dateFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

export function OrderCard({
  order,
  highlight,
}: {
  order: StudentOrder;
  highlight?: boolean;
}) {
  const slot = new Date(order.slot_at);
  const isToday = todayInJakarta(slot) === todayInJakarta();
  const when = `${isToday ? "Hari ini" : dateFormat.format(slot)}, ${formatSlot(minutesInJakarta(slot))} WIB`;
  const option = FULFILLMENT_OPTIONS.find((f) => f.value === order.fulfillment)?.label;
  // old orders may still be "preparing": shown as accepted
  const step = PROGRESS.indexOf(order.status === "preparing" ? "confirmed" : order.status);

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

      {awaitingPayment(order) ? (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          Pre-order: bayar dan unggah bukti sebelum pukul {timeFormat.format(payDeadline(order))},
          atau pesanan batal otomatis. Tenant menerima pesananmu setelah pembayaran masuk.
        </p>
      ) : (
        order.status === "pending" && (
          <p className="text-xs text-muted">
            Menunggu tenant menerima. Jika belum diterima {deadlineText(acceptDeadline(order))},
            pesanan batal otomatis.
          </p>
        )
      )}
      {order.cancel_reason === "not_accepted" && (
        <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          Dibatalkan otomatis karena tenant tidak menerima pesanan tepat waktu.
        </p>
      )}
      {order.cancel_reason === "not_paid" && (
        <p className="rounded-lg bg-red-50 p-2 text-xs text-red-700">
          Dibatalkan otomatis karena pre-order belum dibayar dalam {PAY_WITHIN_MINUTES} menit.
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

      {canConfirmReceived(order.status) && (
        <ConfirmReceivedButton orderId={order.id} delivery={order.fulfillment === "delivery"} />
      )}
      {order.received_at && (
        <p className="flex items-center gap-1.5 text-xs text-green-800">
          <CheckCircle2 className="size-3.5" /> Kamu mengonfirmasi pesanan ini sudah diterima.
        </p>
      )}

      <ul className="text-sm">
        {order.order_items.map((item) => (
          <li key={item.id} className="flex justify-between">
            <span>
              {item.name} × {item.quantity}
            </span>
            <span className="tabular-nums text-muted">{formatPrice(item.unit_price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <Payment order={order} />

      {order.status === "completed" && order.tenant && (
        <ReviewForm orderId={order.id} shopName={order.tenant.name} existing={order.review} />
      )}

      <ReportIssue
        orderId={order.id}
        canReport={canReportIssue(order)}
        reportedNote={order.issue_reported_at ? (order.issue_note ?? "") : null}
        resolved={Boolean(order.issue_resolved_at)}
        chatUrl={whatsappUrl(
          order.tenant?.contact_phone,
          `Halo ${order.tenant?.name ?? ""}, ada masalah dengan pesanan #${order.order_no}.`,
        )}
      />

      <div className="flex items-end justify-between gap-3 border-t border-line pt-3 text-sm">
        <div className="min-w-0 text-muted">
          {order.delivery_address && <p className="truncate">Antar ke: {order.delivery_address}</p>}
          {order.notes && <p className="truncate">Catatan: {order.notes}</p>}
          <p className="font-semibold text-ink">Total {formatPrice(order.total)}</p>
        </div>
        {/* once a pre-order is paid, cancelling (and the refund) goes through the shop */}
        {order.status === "pending" && !order.paid_at && <CancelOrderButton orderId={order.id} />}
        {!isActive(order.status) && order.tenant && (
          <ReorderButton
            tenantId={order.tenant_id}
            items={order.order_items.flatMap((i) =>
              i.menu_item_id ? [{ menuItemId: i.menu_item_id, quantity: i.quantity }] : [],
            )}
          />
        )}
      </div>
    </article>
  );
}

const timeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

/** "pukul 12.15" today; "Jum, 12 Des 09.45" for a pre-order's later deadline */
function deadlineText(at: Date): string {
  return todayInJakarta(at) === todayInJakarta()
    ? `pukul ${timeFormat.format(at)}`
    : `${dateFormat.format(at)} ${timeFormat.format(at)}`;
}

function Payment({ order }: { order: StudentOrder }) {
  if (order.payment_method === "cash") {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-surface p-2 text-sm text-muted">
        <Banknote className="size-4 shrink-0" /> Tunai · bayar ke tenant saat menerima pesanan
      </p>
    );
  }
  const method = order.payment_method;
  const label = PAYMENT_LABEL[method];
  const Icon = method === "qris" ? QrCode : Landmark;
  const canPay =
    order.tenant &&
    (method === "qris" ? order.tenant.qris_image_url : order.tenant.bank_account_number);
  const pay = (reupload: boolean) =>
    canPay && order.tenant ? (
      <PayOnline
        orderId={order.id}
        method={method}
        shop={order.tenant}
        total={order.total}
        reupload={reupload}
      />
    ) : null;

  if (order.paid_at) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-green-50 p-2 text-sm text-green-800">
        <span className="flex items-center gap-2">
          <CheckCircle2 className="size-4 shrink-0" />
          {label} · bukti bayar terkirim pukul {timeFormat.format(new Date(order.paid_at))}
        </span>
        {isActive(order.status) && pay(true)}
      </div>
    );
  }
  if (order.status === "cancelled") return null;
  // a pending order may still be rejected or cancel itself: pay once it's accepted
  // (a pre-order is paid first)
  if (order.status === "pending" && !order.is_pre_order) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-surface p-2 text-sm text-muted">
        <Icon className="size-4 shrink-0" /> {label} · bayar setelah tenant menerima pesananmu;
        pesanan disiapkan setelah kamu bayar
      </p>
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
      {order.payment_rejected_at && (
        <p className="w-full rounded-md bg-red-50 p-2 text-xs text-red-700">
          Bukti bayarmu ditolak tenant
          {order.payment_reject_note && `: “${order.payment_reject_note}”`}. Pastikan sudah
          membayar {formatPrice(order.total)}, lalu unggah bukti yang benar.
        </p>
      )}
      <span className="flex items-center gap-2">
        <Icon className="size-4 shrink-0" />
        {order.is_pre_order || !isActive(order.status)
          ? `${label} · belum ada bukti bayar`
          : `Bayar sekarang (${label}): tenant mulai menyiapkan setelah bukti bayarmu masuk`}
      </span>
      {pay(false) ?? (
        <span className="text-xs">Info pembayaran toko tidak tersedia, bayar langsung ke tenant.</span>
      )}
    </div>
  );
}

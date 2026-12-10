import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { AlertTriangle, Bike, Footprints, MessageCircle, UtensilsCrossed, Wallet } from "lucide-react";
import { LiveOrders } from "@/components/live-orders";
import { OrderStatusBadge } from "@/components/order-status-badge";
import {
  OrderActions,
  RejectPaymentButton,
  ResolveIssueButton,
} from "@/components/tenant/order-actions";
import { shopStatus } from "@/components/tenant/shop-status";
import { TenantTour } from "@/components/tenant/tenant-tour";
import { requireRole } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import {
  PAYMENT_LABEL,
  acceptDeadline,
  awaitingPayment,
  unpaidAccepted,
  countsAsIncome,
  isActive,
  payDeadline,
} from "@/lib/order-status";
import { getOpenIssues, getShopOrdersToday, reportDate, type ShopOrder } from "@/lib/orders";
import { formatSlot, minutesInJakarta, todayInJakarta } from "@/lib/scheduling";
import { getOwnedTenant } from "@/lib/tenants";
import type { Fulfillment } from "@/lib/types";

const OPTION: Record<Fulfillment, { label: string; Icon: typeof Bike }> = {
  pickup: { label: "Ambil sendiri", Icon: Footprints },
  delivery: { label: "Diantar", Icon: Bike },
  dine_in: { label: "Makan di tempat", Icon: UtensilsCrossed },
};

// The tenant's home: today's orders. Shop settings live at /dashboard/settings.
export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const user = await requireRole(["tenant", "admin"], "/dashboard");

  if (user.role === "admin") {
    return (
      <div className="card mx-auto max-w-md p-6 text-center">
        <p>Admin tidak mengelola toko.</p>
        <Link href="/admin" className="mt-3 inline-block text-brand-600 hover:underline">
          Ke persetujuan tenant
        </Link>
      </div>
    );
  }

  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  const [orders, issues, { created, tour }] = await Promise.all([
    getShopOrdersToday(tenant.id),
    getOpenIssues(tenant.id),
    searchParams,
  ]);
  const open = orders.filter((o) => isActive(o.status));
  const done = orders.filter((o) => !isActive(o.status));
  // pre-orders for later days are listed to be accepted, but count toward their own day
  // (or today, once handed over early: same rule as the history page)
  const today = todayInJakarta();
  const todays = orders.filter((o) => reportDate(o) === today);

  const count = (status: ShopOrder["status"]) => orders.filter((o) => o.status === status).length;
  const sum = (list: ShopOrder[]) => list.reduce((total, o) => total + o.total, 0);
  const counted = todays.filter(countsAsIncome);
  const income = sum(counted);
  const earned = sum(counted.filter((o) => !isActive(o.status)));
  const status = shopStatus(tenant);
  const live = tenant.is_approved && tenant.is_active;

  return (
    <div className="space-y-6">
      {/* keyed so a replay from the Info button remounts it, even after it was closed here */}
      <TenantTour key={tour ? "replay" : "first"} tenantId={tenant.id} replay={Boolean(tour)} />
      {created && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Tokomu sudah dibuat. Selanjutnya admin akan meninjaunya sebelum tampil untuk mahasiswa.
        </p>
      )}

      {/* only worth a notice when students can't order right now */}
      {!live && (
        <Link
          href="/dashboard/settings"
          data-tour="status"
          className={`flex items-center gap-3 rounded-2xl p-4 hover:opacity-90 ${status.tone}`}
        >
          <status.Icon className="size-6 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{status.title}</span>
            <span className="text-sm opacity-80">{status.body}</span>
          </span>
          <span className="text-sm font-semibold whitespace-nowrap underline">Pengaturan</span>
        </Link>
      )}

      {issues.length > 0 && <OpenIssues orders={issues} />}

      <section
        data-tour="income"
        className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white shadow-lg sm:p-7">
        <Wallet className="absolute -right-4 -bottom-6 size-40 opacity-10" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm font-medium text-white/80">Pendapatan hari ini · {tenant.name}</p>
            <p className="mt-1 text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
              {formatPrice(income)}
            </p>
            <p className="mt-2 text-sm text-white/85">
              {formatPrice(earned)} dari pesanan selesai · {formatPrice(income - earned)} masih
              berjalan
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Stat label="Pesanan" value={counted.length} />
            <Stat label="Belum selesai" value={open.length} />
            <Stat label="Selesai" value={count("completed")} />
          </dl>
        </div>
      </section>

      <section className="space-y-4">
        <div data-tour="orders" className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl">Belum selesai</h1>
            <p className="text-sm text-muted">
              {count("pending")} menunggu · {count("confirmed") + count("preparing")} diterima ·{" "}
              {count("ready")} siap diambil/diantar
            </p>
          </div>
          <LiveOrders filter={`tenant_id=eq.${tenant.id}`} />
        </div>

        {open.length === 0 ? (
          <p className="card p-8 text-center text-muted">
            {orders.length === 0 ? "Belum ada pesanan hari ini." : "Semua pesanan sudah selesai. 🎉"}
          </p>
        ) : (
          groupBySlot(open).map(([slotAt, slotOrders]) => (
            <div key={slotAt} className="space-y-2">
              <h2 className="flex items-baseline gap-2">
                <span className="text-lg font-semibold tabular-nums">{slotLabel(slotAt)}</span>
                <span className="text-sm text-muted">{slotOrders.length} pesanan</span>
              </h2>
              <div className="grid gap-3 md:grid-cols-2">
                {slotOrders.map((order) => (
                  <ShopOrderCard key={order.id} order={order} />
                ))}
              </div>
            </div>
          ))
        )}
      </section>

      {done.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-2xl">
            Selesai <span className="text-base text-muted">({done.length})</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {/* latest slot first: the most recently finished on top */}
            {[...done].reverse().map((order) => (
              <ShopOrderCard key={order.id} order={order} showTime />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const reportedFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

// Students who say an order went wrong after it was finished (e.g. never arrived).
// Shown until the tenant marks each one handled, whatever day the order was.
function OpenIssues({ orders }: { orders: ShopOrder[] }) {
  return (
    <section className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4">
      <h2 className="flex items-center gap-2 font-semibold text-red-800">
        <AlertTriangle className="size-5" /> Laporan pelanggan ({orders.length})
      </h2>
      <p className="text-sm text-red-800/80">
        Pelanggan ini bilang pesanannya bermasalah. Hubungi mereka, selesaikan (antar ulang atau
        kembalikan uang), lalu tandai sudah ditangani.
      </p>
      <ul className="space-y-2">
        {orders.map((order) => {
          const phone = order.student?.phone?.replace(/\D/g, "").replace(/^0/, "62");
          return (
            <li key={order.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">
                  #{order.order_no} · {order.student?.full_name ?? "Mahasiswa"} ·{" "}
                  {formatPrice(order.total)}
                </p>
                <p>“{order.issue_note}”</p>
                <p className="text-xs text-muted">
                  Pesanan {reportedFormat.format(new Date(order.slot_at))} · dilaporkan{" "}
                  {reportedFormat.format(new Date(order.issue_reported_at!))}
                  {phone && (
                    <>
                      {" · "}
                      <a
                        href={`https://wa.me/${phone}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-green-700 hover:underline"
                      >
                        <MessageCircle className="size-3" /> WhatsApp
                      </a>
                    </>
                  )}
                </p>
              </div>
              <ResolveIssueButton orderId={order.id} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// group by slot so the kitchen sees what is due together (orders arrive sorted by slot)
function groupBySlot(orders: ShopOrder[]): [number, ShopOrder[]][] {
  const bySlot = new Map<number, ShopOrder[]>();
  for (const order of orders) {
    const slotAt = new Date(order.slot_at).getTime();
    bySlot.set(slotAt, [...(bySlot.get(slotAt) ?? []), order]);
  }
  return [...bySlot.entries()];
}

const dayFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** "12.30" today; "Jum, 12 Des · 10.00" for a pre-order on a later day */
function slotLabel(slotAt: number): string {
  const slot = new Date(slotAt);
  const time = formatSlot(minutesInJakarta(slot));
  return todayInJakarta(slot) === todayInJakarta() ? time : `${dayFormat.format(slot)} · ${time}`;
}

function ShopOrderCard({ order, showTime }: { order: ShopOrder; showTime?: boolean }) {
  const { label, Icon } = OPTION[order.fulfillment];
  const phone = order.student?.phone?.replace(/\D/g, "").replace(/^0/, "62");

  return (
    <article className={clsx("card space-y-3 p-4", !isActive(order.status) && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-lg bg-ink px-2 py-1 text-lg leading-none font-bold text-white tabular-nums">
          #{order.order_no}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{order.student?.full_name ?? "Mahasiswa"}</p>
          <p className="inline-flex items-center gap-1 text-sm text-muted">
            <Icon className="size-4" /> {label}
            {showTime && <> · {formatSlot(minutesInJakarta(new Date(order.slot_at)))}</>}
            {order.is_pre_order && (
              <span className="rounded bg-brand-100 px-1.5 text-[11px] font-semibold text-brand-700">
                PO
              </span>
            )}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      {awaitingPayment(order) ? (
        <p className="rounded-lg bg-zinc-100 px-2 py-1 text-xs text-zinc-700">
          Menunggu pembayaran pelanggan. Bisa diterima setelah bukti bayar masuk; batal otomatis{" "}
          {deadlineFormat(payDeadline(order))} jika belum dibayar.
        </p>
      ) : (
        order.status === "pending" && (
          <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">
            Terima sebelum {deadlineFormat(acceptDeadline(order))}, atau pesanan batal otomatis.
          </p>
        )
      )}
      {unpaidAccepted(order) && (
        <p className="rounded-lg bg-zinc-100 px-2 py-1 text-xs text-zinc-700">
          Menunggu pembayaran pelanggan. Siapkan pesanan setelah bukti bayar masuk, atau batalkan
          jika tidak dibayar.
        </p>
      )}
      {order.cancel_reason === "not_accepted" && (
        <p className="text-xs text-muted">Batal otomatis: tidak diterima tepat waktu.</p>
      )}
      {order.cancel_reason === "not_paid" && (
        <p className="text-xs text-muted">Batal otomatis: pre-order tidak dibayar.</p>
      )}
      {order.received_at && <p className="text-xs text-green-700">✅ Pelanggan mengonfirmasi sudah diterima.</p>}
      {order.issue_reported_at && (
        <p className="rounded-lg bg-red-50 px-2 py-1 text-xs text-red-700">
          ⚠️ Dilaporkan pelanggan: “{order.issue_note}”
          {order.issue_resolved_at ? " · sudah ditangani" : ""}
        </p>
      )}

      <ul className="text-sm">
        {order.order_items.map((item) => (
          <li key={item.id} className="flex justify-between gap-2">
            <span>
              <b>{item.quantity}×</b> {item.name}
            </span>
            <span className="tabular-nums text-muted">{formatPrice(item.unit_price * item.quantity)}</span>
          </li>
        ))}
      </ul>

      {(order.delivery_address || order.notes) && (
        <div className="rounded-lg bg-surface p-2 text-sm">
          {order.delivery_address && <p>📍 {order.delivery_address}</p>}
          {order.notes && <p>📝 {order.notes}</p>}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
        <div className="text-sm">
          <p className="font-semibold">{formatPrice(order.total)}</p>
          <PaymentBadge order={order} />
          {phone && (
            <a
              href={`https://wa.me/${phone}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-green-700 hover:underline"
            >
              <MessageCircle className="size-3.5" /> WhatsApp
            </a>
          )}
        </div>
        <OrderActions
          orderId={order.id}
          status={order.status}
          awaitingPayment={awaitingPayment(order) || unpaidAccepted(order)}
        />
      </div>
    </article>
  );
}

const timeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  hour: "2-digit",
  minute: "2-digit",
});

/** time only when it is today; a pre-order's deadline can be days away */
function deadlineFormat(at: Date): string {
  return todayInJakarta(at) === todayInJakarta()
    ? timeFormat.format(at)
    : `${dayFormat.format(at)} ${timeFormat.format(at)}`;
}

// the proof is the student's upload: the tenant checks it against their account
function PaymentBadge({ order }: { order: ShopOrder }) {
  if (order.payment_method === "cash") {
    return <p className="text-xs text-muted">💵 Tunai</p>;
  }
  const label = PAYMENT_LABEL[order.payment_method];
  // shown until a new proof comes in, and after it as a warning for the shop
  const rejected = order.payment_reject_count > 0 && (
    <p className="text-xs text-red-700">
      ⛔ Bukti ditolak{order.payment_reject_count > 1 && ` ${order.payment_reject_count}×`}
      {order.payment_reject_note && `: “${order.payment_reject_note}”`}
    </p>
  );
  if (!order.paid_at) {
    return (
      <>
        {rejected}
        <p className="text-xs text-amber-700">
          ⏳ {label} · {order.payment_rejected_at ? "menunggu bukti baru" : "belum ada bukti"}
        </p>
      </>
    );
  }
  return (
    <>
      {rejected}
      <p className="text-xs text-green-700">
        ✅ {label} · bukti {timeFormat.format(new Date(order.paid_at))}
        {order.proof_url && (
          <>
            {" · "}
            <a href={order.proof_url} target="_blank" rel="noreferrer" className="font-semibold underline">
              Lihat bukti
            </a>
          </>
        )}
      </p>
      {isActive(order.status) && <RejectPaymentButton orderId={order.id} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-16 flex-col-reverse rounded-xl bg-white/15 px-3 py-2 backdrop-blur-sm">
      <dt className="text-[11px] text-white/80">{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

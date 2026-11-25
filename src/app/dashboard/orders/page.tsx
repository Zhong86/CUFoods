import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { Bike, Footprints, MessageCircle, UtensilsCrossed, Wallet } from "lucide-react";
import { LiveOrders } from "@/components/live-orders";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { OrderActions } from "@/components/tenant/order-actions";
import { requireRole } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { isActive } from "@/lib/order-status";
import { getShopOrdersToday, type ShopOrder } from "@/lib/orders";
import { formatSlot, minutesInJakarta } from "@/lib/scheduling";
import { getOwnedTenant } from "@/lib/tenants";
import type { Fulfillment } from "@/lib/types";

const OPTION: Record<Fulfillment, { label: string; Icon: typeof Bike }> = {
  pickup: { label: "Ambil sendiri", Icon: Footprints },
  delivery: { label: "Diantar", Icon: Bike },
  dine_in: { label: "Makan di tempat", Icon: UtensilsCrossed },
};

export default function ShopOrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <ShopOrders searchParams={searchParams} />
    </Suspense>
  );
}

async function ShopOrders({ searchParams }: Pick<PageProps<"/dashboard/orders">, "searchParams">) {
  const user = await requireRole(["tenant"], "/dashboard/orders");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  const [orders, { show }] = await Promise.all([getShopOrdersToday(tenant.id), searchParams]);
  const showAll = show === "all";
  const visible = showAll ? orders : orders.filter((o) => isActive(o.status));

  // group by slot so the kitchen sees what is due together
  const bySlot = new Map<number, ShopOrder[]>();
  for (const order of visible) {
    const minutes = minutesInJakarta(new Date(order.slot_at));
    bySlot.set(minutes, [...(bySlot.get(minutes) ?? []), order]);
  }

  const count = (status: ShopOrder["status"]) => orders.filter((o) => o.status === status).length;
  const sum = (list: ShopOrder[]) => list.reduce((total, o) => total + o.total, 0);
  const counted = orders.filter((o) => o.status !== "cancelled");
  const income = sum(counted);
  const earned = sum(orders.filter((o) => o.status === "completed"));

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white shadow-lg sm:p-7">
        <Wallet className="absolute -right-4 -bottom-6 size-40 opacity-10" aria-hidden />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm font-medium text-white/80">Pendapatan hari ini</p>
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
            <Stat label="Menunggu" value={count("pending")} />
            <Stat label="Siap" value={count("ready")} />
          </dl>
        </div>
      </section>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Pesanan hari ini</h1>
          <p className="text-sm text-muted">
            {count("pending")} menunggu · {count("confirmed") + count("preparing")} diproses ·{" "}
            {count("ready")} siap
          </p>
        </div>
        <div className="flex items-center gap-3">
          <LiveOrders filter={`tenant_id=eq.${tenant.id}`} />
          <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm">
            <FilterLink href="/dashboard/orders" active={!showAll}>
              Aktif
            </FilterLink>
            <FilterLink href="/dashboard/orders?show=all" active={showAll}>
              Semua
            </FilterLink>
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          {orders.length === 0 ? "Belum ada pesanan hari ini." : "Tidak ada pesanan aktif saat ini."}
        </p>
      ) : (
        [...bySlot.entries()].map(([minutes, slotOrders]) => (
          <section key={minutes} className="space-y-2">
            <h2 className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tabular-nums">{formatSlot(minutes)}</span>
              <span className="text-sm text-muted">
                {slotOrders.length} pesanan
              </span>
            </h2>
            <div className="grid gap-3 md:grid-cols-2">
              {slotOrders.map((order) => (
                <ShopOrderCard key={order.id} order={order} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function ShopOrderCard({ order }: { order: ShopOrder }) {
  const { label, Icon } = OPTION[order.fulfillment];
  const phone = order.student?.phone?.replace(/\D/g, "").replace(/^0/, "62");

  return (
    <article className={clsx("card space-y-3 p-4", !isActive(order.status) && "opacity-60")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold">{order.student?.full_name ?? "Mahasiswa"}</p>
          <p className="inline-flex items-center gap-1 text-sm text-muted">
            <Icon className="size-4" /> {label}
          </p>
        </div>
        <OrderStatusBadge status={order.status} />
      </div>

      <ul className="text-sm">
        {order.order_items.map((item) => (
          <li key={item.menu_item_id} className="flex justify-between gap-2">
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
        <OrderActions orderId={order.id} status={order.status} />
      </div>
    </article>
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

function FilterLink({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      className={clsx(
        "rounded-md px-3 py-1",
        active ? "bg-brand-500 font-semibold text-white" : "text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

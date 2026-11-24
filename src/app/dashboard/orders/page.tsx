import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { Bike, Footprints, MessageCircle, UtensilsCrossed } from "lucide-react";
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
  pickup: { label: "Pickup", Icon: Footprints },
  delivery: { label: "Delivery", Icon: Bike },
  dine_in: { label: "Dine-in", Icon: UtensilsCrossed },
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
  const revenue = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((sum, o) => sum + o.total, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl">Today&apos;s orders</h1>
          <p className="text-sm text-muted">
            {count("pending")} waiting · {count("confirmed") + count("preparing")} in progress ·{" "}
            {count("ready")} ready · {formatPrice(revenue)} total
          </p>
        </div>
        <div className="flex items-center gap-3">
          <LiveOrders filter={`tenant_id=eq.${tenant.id}`} />
          <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm">
            <FilterLink href="/dashboard/orders" active={!showAll}>
              Active
            </FilterLink>
            <FilterLink href="/dashboard/orders?show=all" active={showAll}>
              All
            </FilterLink>
          </div>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="card p-8 text-center text-muted">
          {orders.length === 0 ? "No orders yet today." : "No active orders right now."}
        </p>
      ) : (
        [...bySlot.entries()].map(([minutes, slotOrders]) => (
          <section key={minutes} className="space-y-2">
            <h2 className="flex items-baseline gap-2">
              <span className="text-lg font-semibold tabular-nums">{formatSlot(minutes)}</span>
              <span className="text-sm text-muted">
                {slotOrders.length} order{slotOrders.length > 1 ? "s" : ""}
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
          <p className="truncate font-semibold">{order.student?.full_name ?? "Student"}</p>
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

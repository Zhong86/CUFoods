import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import clsx from "clsx";
import { LiveOrders } from "@/components/live-orders";
import { OrderStatusBadge } from "@/components/order-status-badge";
import { requireRole } from "@/lib/auth";
import { formatPrice } from "@/lib/format";
import { PAYMENT_LABEL, countsAsIncome } from "@/lib/order-status";
import { getShopOrdersBetween, reportDate, type ShopOrder } from "@/lib/orders";
import { FULFILLMENT_OPTIONS, TIME_ZONE, formatSlot, minutesInJakarta, todayInJakarta } from "@/lib/scheduling";
import { getOwnedTenant } from "@/lib/tenants";

const RANGES = [7, 30] as const;

export default function HistoryPage({ searchParams }: PageProps<"/dashboard/history">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <History searchParams={searchParams} />
    </Suspense>
  );
}

/** "YYYY-MM-DD" `days` days before the given WIB date. */
function daysBefore(date: string, days: number) {
  const d = new Date(`${date}T12:00:00+07:00`);
  d.setUTCDate(d.getUTCDate() - days);
  return todayInJakarta(d);
}

const timeFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

const dayLabel = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
});

interface DaySummary {
  date: string;
  orders: ShopOrder[];
  /** orders that count as sales (same rule as income) */
  counted: number;
  income: number;
  completed: number;
  cancelled: number;
  autoCancelled: number;
  unclaimed: number;
}

async function History({ searchParams }: Pick<PageProps<"/dashboard/history">, "searchParams">) {
  const user = await requireRole(["tenant"], "/dashboard/history");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  const params = await searchParams;
  const range = RANGES.find((r) => String(r) === params.range) ?? 7;
  const today = todayInJakarta();
  const from = daysBefore(today, range - 1);
  const orders = await getShopOrdersBetween(tenant.id, from, today);

  // one row per day in the range, newest first, including days without orders
  const days: DaySummary[] = Array.from({ length: range }, (_, i) => daysBefore(today, i)).map(
    (date) => {
      const list = orders.filter((o) => reportDate(o) === date);
      return {
        date,
        orders: list,
        counted: list.filter(countsAsIncome).length,
        income: list.filter(countsAsIncome).reduce((n, o) => n + o.total, 0),
        completed: list.filter((o) => o.status === "completed").length,
        cancelled: list.filter((o) => o.status === "cancelled").length,
        autoCancelled: list.filter((o) => o.cancel_reason === "not_accepted").length,
        unclaimed: list.filter((o) => o.status === "unclaimed").length,
      };
    },
  );

  const counted = orders.filter(countsAsIncome);
  const income = counted.reduce((n, o) => n + o.total, 0);
  const maxIncome = Math.max(1, ...days.map((d) => d.income));
  const selected = days.find((d) => d.date === params.day) ?? null;

  // best sellers by portions, from orders that count as income
  const items = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const order of counted) {
    for (const item of order.order_items) {
      const row = items.get(item.name) ?? { name: item.name, qty: 0, revenue: 0 };
      row.qty += item.quantity;
      row.revenue += item.quantity * item.unit_price;
      items.set(item.name, row);
    }
  }
  const topItems = [...items.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);

  // how sales were paid; online "paid" means the student uploaded a proof
  const sum = (list: ShopOrder[]) => list.reduce((n, o) => n + o.total, 0);
  const cash = counted.filter((o) => o.payment_method === "cash");
  const onlinePaid = counted.filter((o) => o.payment_method !== "cash" && o.paid_at);
  const onlineUnpaid = counted.filter((o) => o.payment_method !== "cash" && !o.paid_at);
  const payments = [
    { label: "Tunai", orders: cash, tone: "" },
    { label: "QRIS / transfer · ada bukti", orders: onlinePaid, tone: "text-green-700" },
    { label: "QRIS / transfer · belum ada bukti", orders: onlineUnpaid, tone: "text-amber-700" },
  ];

  return (
    <div className="space-y-6">
      {/* new orders, payments and status changes show up without reloading */}
      <LiveOrders filter={`tenant_id=eq.${tenant.id}`} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{tenant.name}</p>
          <h1 className="font-display text-3xl">Riwayat & laporan</h1>
        </div>
        <div className="flex rounded-lg border border-line bg-white p-0.5 text-sm">
          {RANGES.map((r) => (
            <Link
              key={r}
              href={`/dashboard/history?range=${r}`}
              className={clsx(
                "rounded-md px-3 py-1",
                r === range ? "bg-brand-500 font-semibold text-white" : "text-muted hover:text-ink",
              )}
            >
              {r} hari
            </Link>
          ))}
        </div>
      </header>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label={`Pendapatan ${range} hari`} value={formatPrice(income)} strong />
        <Kpi label="Pesanan" value={String(counted.length)} />
        <Kpi
          label="Rata-rata per pesanan"
          value={counted.length ? formatPrice(Math.round(income / counted.length)) : "-"}
        />
        <Kpi
          label="Batal otomatis · tidak diambil"
          value={`${days.reduce((n, d) => n + d.autoCancelled, 0)} · ${days.reduce((n, d) => n + d.unclaimed, 0)}`}
        />
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_300px]">
        <section className="card overflow-x-auto p-2">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="p-2 font-medium">Hari</th>
                <th className="p-2 font-medium">Pendapatan</th>
                <th className="p-2 text-right font-medium">Pesanan</th>
                <th className="hidden p-2 text-right font-medium sm:table-cell">Selesai</th>
                <th className="hidden p-2 text-right font-medium sm:table-cell">Batal</th>
                <th className="hidden p-2 text-right font-medium sm:table-cell">Tak diambil</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr
                  key={d.date}
                  className={clsx(
                    "border-t border-line",
                    selected?.date === d.date && "bg-brand-50",
                  )}
                >
                  <td className="p-2 whitespace-nowrap">
                    <Link
                      href={`/dashboard/history?range=${range}&day=${d.date}`}
                      className="font-medium text-brand-600 hover:underline"
                    >
                      {d.date === today ? "Hari ini" : dayLabel.format(new Date(`${d.date}T12:00:00+07:00`))}
                    </Link>
                  </td>
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className="h-full bg-brand-500"
                          style={{ width: `${(d.income / maxIncome) * 100}%` }}
                        />
                      </div>
                      <span className="tabular-nums">{formatPrice(d.income)}</span>
                    </div>
                  </td>
                  <td className="p-2 text-right tabular-nums">{d.counted}</td>
                  <td className="hidden p-2 text-right tabular-nums sm:table-cell">{d.completed}</td>
                  <td className="hidden p-2 text-right tabular-nums sm:table-cell">{d.cancelled}</td>
                  <td className="hidden p-2 text-right tabular-nums sm:table-cell">{d.unclaimed}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <div className="space-y-6">
          <section className="card p-4">
            <h2 className="font-semibold">Pembayaran</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {payments.map((p) => (
                <div key={p.label} className="flex items-baseline gap-2">
                  <dt className={clsx("min-w-0 flex-1", p.tone)}>{p.label}</dt>
                  <span className="text-xs text-muted tabular-nums">{p.orders.length}×</span>
                  <dd className="w-24 text-right tabular-nums">{formatPrice(sum(p.orders))}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-xs text-muted">
              Bukti bayar QRIS/transfer tidak dicek otomatis. Cocokkan dengan mutasi di aplikasi bank/e-wallet-mu.
            </p>
          </section>

          <section className="card p-4">
            <h2 className="font-semibold">Menu terlaris</h2>
            {topItems.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Belum ada penjualan di periode ini.</p>
            ) : (
              <ol className="mt-3 space-y-2 text-sm">
                {topItems.map((item, i) => (
                  <li key={item.name} className="flex items-baseline gap-2">
                    <span className="w-4 text-muted tabular-nums">{i + 1}.</span>
                    <span className="min-w-0 flex-1 truncate">{item.name}</span>
                    <span className="text-xs text-muted tabular-nums">{item.qty}×</span>
                    <span className="w-24 text-right tabular-nums">{formatPrice(item.revenue)}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {selected && <DayOrders day={selected} today={today} />}
    </div>
  );
}

function DayOrders({ day, today }: { day: DaySummary; today: string }) {
  const title =
    day.date === today ? "Hari ini" : dayLabel.format(new Date(`${day.date}T12:00:00+07:00`));
  return (
    <section className="card overflow-x-auto p-2">
      <h2 className="p-2 font-semibold">
        Pesanan {title} <span className="text-sm text-muted">({day.orders.length})</span>
      </h2>
      {day.orders.length === 0 ? (
        <p className="p-2 text-sm text-muted">Tidak ada pesanan.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="p-2 font-medium">No.</th>
              <th className="p-2 font-medium">Jam</th>
              <th className="p-2 font-medium">Mahasiswa</th>
              <th className="hidden p-2 font-medium md:table-cell">Menu</th>
              <th className="p-2 text-right font-medium">Total</th>
              <th className="p-2 font-medium">Bayar</th>
              <th className="p-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {day.orders.map((o) => (
              <tr key={o.id} className="border-t border-line align-top">
                <td className="p-2 font-semibold tabular-nums">#{o.order_no}</td>
                <td className="p-2 tabular-nums">
                  {formatSlot(minutesInJakarta(new Date(o.slot_at)))}
                  {/* a pre-order finished before its pickup day */}
                  {todayInJakarta(new Date(o.slot_at)) !== day.date && (
                    <span className="block text-xs text-muted">
                      PO {dayLabel.format(new Date(o.slot_at))}
                    </span>
                  )}
                </td>
                <td className="p-2">
                  {o.student?.full_name ?? "Mahasiswa"}
                  <span className="block text-xs text-muted">
                    {FULFILLMENT_OPTIONS.find((f) => f.value === o.fulfillment)?.label}
                  </span>
                </td>
                <td className="hidden p-2 text-xs text-muted md:table-cell">
                  {o.order_items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                </td>
                <td className="p-2 text-right tabular-nums">{formatPrice(o.total)}</td>
                <td className="p-2 text-xs">
                  {o.payment_method === "cash" ? (
                    "Tunai"
                  ) : o.paid_at ? (
                    <span className="text-green-700">
                      {PAYMENT_LABEL[o.payment_method]} ✓
                      {o.proof_url ? (
                        <a href={o.proof_url} target="_blank" rel="noreferrer" className="block underline">
                          bukti {timeFormat.format(new Date(o.paid_at))}
                        </a>
                      ) : (
                        <span className="block text-muted">{timeFormat.format(new Date(o.paid_at))}</span>
                      )}
                    </span>
                  ) : (
                    <span className="text-amber-700">{PAYMENT_LABEL[o.payment_method]} · belum</span>
                  )}
                </td>
                <td className="p-2">
                  <OrderStatusBadge status={o.status} />
                  {o.cancel_reason === "not_accepted" && (
                    <span className="mt-1 block text-[11px] text-muted">otomatis</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Kpi({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={clsx(
        "flex flex-col-reverse rounded-2xl p-4",
        strong ? "bg-gradient-to-br from-brand-500 to-brand-700 text-white" : "card",
      )}
    >
      <dt className={clsx("text-xs", strong ? "text-white/80" : "text-muted")}>{label}</dt>
      <dd className="text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

import type { Order, OrderStatus } from "./types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu tenant",
  confirmed: "Dikonfirmasi",
  preparing: "Disiapkan",
  ready: "Siap",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  unclaimed: "Tidak diambil",
};

export const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-sky-100 text-sky-900",
  preparing: "bg-brand-100 text-brand-700",
  ready: "bg-green-100 text-green-800",
  completed: "bg-zinc-100 text-zinc-700",
  cancelled: "bg-red-50 text-red-700",
  unclaimed: "bg-zinc-200 text-zinc-700",
};

/** The forward step a tenant can take (matches set_order_status in SQL). */
export const NEXT_STATUS: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  pending: { status: "confirmed", label: "Terima" },
  confirmed: { status: "preparing", label: "Mulai siapkan" },
  preparing: { status: "ready", label: "Tandai siap" },
  ready: { status: "completed", label: "Selesai" },
};

export const TENANT_CAN_CANCEL: OrderStatus[] = ["pending", "confirmed"];

export const PROGRESS: OrderStatus[] = ["pending", "confirmed", "preparing", "ready", "completed"];

/** Pending orders must be accepted this long before their slot (expire_unaccepted_orders). */
export const ACCEPT_BEFORE_MINUTES = 15;

/** When a pending order is cancelled automatically if the tenant hasn't accepted it. */
export function acceptDeadline(order: Pick<Order, "slot_at" | "created_at">): Date {
  const beforeSlot = new Date(order.slot_at).getTime() - ACCEPT_BEFORE_MINUTES * 60_000;
  const afterPlaced = new Date(order.created_at).getTime() + 5 * 60_000;
  return new Date(Math.max(beforeSlot, afterPlaced));
}

/** Money the shop has or will receive: not cancelled; unclaimed only if paid by QRIS. */
export function countsAsIncome(order: Pick<Order, "status" | "paid_at">) {
  if (order.status === "cancelled") return false;
  if (order.status === "unclaimed") return order.paid_at !== null;
  return true;
}

export function isActive(status: OrderStatus) {
  return status !== "completed" && status !== "cancelled" && status !== "unclaimed";
}

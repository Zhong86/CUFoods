import type { Order, OrderStatus, PaymentMethod } from "./types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu tenant",
  confirmed: "Diterima",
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
  confirmed: { status: "ready", label: "Tandai siap" },
  preparing: { status: "ready", label: "Tandai siap" },
  ready: { status: "completed", label: "Selesai" },
};

export const TENANT_CAN_CANCEL: OrderStatus[] = ["pending", "confirmed"];

/** Three steps before completed: waiting, accepted, ready ("preparing" is no longer used). */
export const PROGRESS: OrderStatus[] = ["pending", "confirmed", "ready", "completed"];

/** Pending orders must be accepted this long before their slot (expire_unaccepted_orders). */
export const ACCEPT_BEFORE_MINUTES = 15;

/** Unpaid online orders cancel themselves this long after they were placed (expire_unaccepted_orders). */
export const PAY_WITHIN_MINUTES = 30;

/** An online order (QRIS / transfer) is paid before the shop can accept it (set_order_status). */
export function awaitingPayment(order: Pick<Order, "payment_method" | "status" | "paid_at">) {
  return order.payment_method !== "cash" && order.status === "pending" && order.paid_at === null;
}

/**
 * Accepted and paid online, but not paid yet: the shop prepares it once the proof is in
 * (set_order_status refuses "ready" before that). Cash is paid on handover.
 */
export function unpaidAccepted(
  order: Pick<Order, "payment_method" | "status" | "paid_at">,
): boolean {
  return (
    order.payment_method !== "cash" &&
    order.paid_at === null &&
    (order.status === "confirmed" || order.status === "preparing")
  );
}

/** When an unpaid pre-order is cancelled automatically (the clock restarts at a rejected proof). */
export function payDeadline(
  order: Pick<Order, "slot_at" | "created_at" | "payment_rejected_at">,
): Date {
  const from = Math.max(
    new Date(order.created_at).getTime(),
    order.payment_rejected_at ? new Date(order.payment_rejected_at).getTime() : 0,
  );
  const afterPlaced = from + PAY_WITHIN_MINUTES * 60_000;
  const beforeSlot = new Date(order.slot_at).getTime() - ACCEPT_BEFORE_MINUTES * 60_000;
  return new Date(Math.min(afterPlaced, beforeSlot));
}

/** When a pending order is cancelled automatically if the tenant hasn't accepted it. */
export function acceptDeadline(order: Pick<Order, "slot_at" | "created_at">): Date {
  const beforeSlot = new Date(order.slot_at).getTime() - ACCEPT_BEFORE_MINUTES * 60_000;
  const afterPlaced = new Date(order.created_at).getTime() + 5 * 60_000;
  return new Date(Math.max(beforeSlot, afterPlaced));
}

/** Money the shop has or will receive: not cancelled; unclaimed only if paid online. */
export function countsAsIncome(order: Pick<Order, "status" | "paid_at">) {
  if (order.status === "cancelled") return false;
  if (order.status === "unclaimed") return order.paid_at !== null;
  return true;
}

export function isActive(status: OrderStatus) {
  return status !== "completed" && status !== "cancelled" && status !== "unclaimed";
}

/** How long after an order is finished the student can still report a problem. */
export const REPORT_WINDOW_HOURS = 24;

/** The student can say "I got it" once the shop accepted (matches confirm_order_received). */
export function canConfirmReceived(status: OrderStatus) {
  return status === "confirmed" || status === "preparing" || status === "ready";
}

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: "Tunai",
  qris: "QRIS",
  transfer: "Transfer bank",
};

/** Whether the student can still report this order (matches report_order_issue). */
export function canReportIssue(
  order: Pick<Order, "status" | "finished_at" | "slot_at" | "issue_reported_at">,
  now = Date.now(),
) {
  if (order.status !== "completed" && order.status !== "unclaimed") return false;
  if (order.issue_reported_at) return false;
  const finished = new Date(order.finished_at ?? order.slot_at).getTime();
  return now <= finished + REPORT_WINDOW_HOURS * 3_600_000;
}

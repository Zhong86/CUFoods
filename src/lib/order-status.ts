import type { OrderStatus } from "./types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Menunggu tenant",
  confirmed: "Dikonfirmasi",
  preparing: "Disiapkan",
  ready: "Siap",
  completed: "Selesai",
  cancelled: "Dibatalkan",
};

export const STATUS_STYLE: Record<OrderStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-sky-100 text-sky-900",
  preparing: "bg-brand-100 text-brand-700",
  ready: "bg-green-100 text-green-800",
  completed: "bg-zinc-100 text-zinc-700",
  cancelled: "bg-red-50 text-red-700",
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

export function isActive(status: OrderStatus) {
  return status !== "completed" && status !== "cancelled";
}

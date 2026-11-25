"use client";

import { useState, useTransition } from "react";
import type { OrderStatus } from "@/lib/types";
import { NEXT_STATUS, TENANT_CAN_CANCEL } from "@/lib/order-status";
import { setOrderStatus } from "@/app/dashboard/orders/actions";

export function OrderActions({ orderId, status }: { orderId: string; status: OrderStatus }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const next = NEXT_STATUS[status];

  function update(to: OrderStatus) {
    setError(null);
    startTransition(async () => {
      const result = await setOrderStatus(orderId, to);
      if (result.error) setError(result.error);
    });
  }

  if (!next && !TENANT_CAN_CANCEL.includes(status)) return null;
  const canMarkUnclaimed = status === "ready";

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {TENANT_CAN_CANCEL.includes(status) && (
        <button
          type="button"
          disabled={pending}
          onClick={() => confirm("Batalkan pesanan ini?") && update("cancelled")}
          className="rounded-lg px-2 py-1.5 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
        >
          Batalkan
        </button>
      )}
      {canMarkUnclaimed && (
        <button
          type="button"
          disabled={pending}
          onClick={() => confirm("Tandai pesanan ini tidak diambil?") && update("unclaimed")}
          className="rounded-lg px-2 py-1.5 text-sm text-muted hover:bg-zinc-100 disabled:opacity-50"
        >
          Tidak diambil
        </button>
      )}
      {next && (
        <button
          type="button"
          disabled={pending}
          onClick={() => update(next.status)}
          className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          {pending ? "Menyimpan…" : next.label}
        </button>
      )}
      {error && <p className="w-full text-right text-xs text-red-600">{error}</p>}
    </div>
  );
}

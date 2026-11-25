"use client";

import { useState, useTransition } from "react";
import { cancelMyOrder } from "@/app/orders/actions";

export function CancelOrderButton({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm("Batalkan pesanan ini?")) return;
          setError(null);
          startTransition(async () => {
            const result = await cancelMyOrder(orderId);
            if (result.error) setError(result.error);
          });
        }}
        className="text-sm text-red-600 hover:underline disabled:opacity-50"
      >
        {pending ? "Membatalkan…" : "Batalkan pesanan"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

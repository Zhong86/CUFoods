"use client";

import { useState, useTransition } from "react";
import { XCircle } from "lucide-react";
import { cancelMyOrder } from "@/app/orders/actions";
import { ConfirmDialog } from "./confirm-dialog";

/** Shown while the tenant hasn't accepted yet; the database refuses it after that. */
export function CancelOrderButton({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setAsking(false);
    setError(null);
    startTransition(async () => {
      const result = await cancelMyOrder(orderId);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
      >
        <XCircle className="size-4" />
        {pending ? "Membatalkan…" : "Batalkan pesanan"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <ConfirmDialog
        open={asking}
        title="Batalkan pesanan ini?"
        body="Tenant belum menerima pesananmu, jadi bisa dibatalkan sekarang. Slotnya akan dilepas untuk orang lain."
        confirmLabel="Ya, batalkan"
        cancelLabel="Jangan"
        onConfirm={cancel}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

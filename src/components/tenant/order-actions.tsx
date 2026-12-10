"use client";

import { useState, useTransition } from "react";
import type { OrderStatus } from "@/lib/types";
import { NEXT_STATUS, TENANT_CAN_CANCEL } from "@/lib/order-status";
import { rejectPayment, resolveIssue, setOrderStatus } from "@/app/dashboard/orders/actions";

export function OrderActions({
  orderId,
  status,
  awaitingPayment = false,
}: {
  orderId: string;
  status: OrderStatus;
  /** paid online but not yet: a pre-order is accepted, an accepted order prepared, once paid */
  awaitingPayment?: boolean;
}) {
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
          disabled={pending || awaitingPayment}
          title={awaitingPayment ? "Lanjutkan setelah pelanggan membayar" : undefined}
          onClick={() => update(next.status)}
          className="rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          {pending ? "Menyimpan…" : awaitingPayment ? "Menunggu bayar" : next.label}
        </button>
      )}
      {error && <p className="w-full text-right text-xs text-red-600">{error}</p>}
    </div>
  );
}

const REJECT_REASONS = [
  "Gambar bukan bukti pembayaran",
  "Nominal tidak sesuai",
  "Dana belum masuk",
];

/** "Tolak bukti": the payment proof isn't proper, so the student has to send a new one. */
export function RejectPaymentButton({ orderId }: { orderId: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-semibold text-red-600 underline hover:text-red-700"
      >
        Tolak bukti
      </button>
    );
  }

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await rejectPayment(orderId, note);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  }

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-900">
      <p className="font-semibold">Kenapa bukti ini ditolak?</p>
      <div className="flex flex-wrap gap-1">
        {REJECT_REASONS.map((reason) => (
          <button
            key={reason}
            type="button"
            onClick={() => setNote(reason)}
            className={
              note === reason
                ? "rounded-full border border-red-500 bg-white px-2 py-0.5 font-medium"
                : "rounded-full border border-red-200 bg-white px-2 py-0.5 hover:border-red-400"
            }
          >
            {reason}
          </button>
        ))}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={200}
        placeholder="Alasan lain…"
        className="input text-xs text-ink"
      />
      <p className="text-red-800">
        Pesanan kembali belum dibayar dan pelanggan diminta mengunggah bukti baru.
      </p>
      {error && <p className="text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="rounded-lg px-2 py-1 text-muted hover:bg-white"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={pending || note.trim() === ""}
          onClick={submit}
          className="rounded-lg bg-red-600 px-3 py-1 font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {pending ? "Menyimpan…" : "Tolak bukti"}
        </button>
      </div>
    </div>
  );
}

/** "Sudah ditangani": the tenant has sorted out a student's report. */
export function ResolveIssueButton({ orderId }: { orderId: string }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (!confirm("Tandai laporan ini sudah ditangani? Pelanggan akan melihatnya.")) return;
          setError(null);
          startTransition(async () => {
            const result = await resolveIssue(orderId);
            if (result.error) setError(result.error);
          });
        }}
        className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
      >
        {pending ? "Menyimpan…" : "Sudah ditangani"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

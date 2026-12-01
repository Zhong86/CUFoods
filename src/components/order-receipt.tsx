"use client";

import { useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, MessageCircle, PackageCheck } from "lucide-react";
import { confirmReceived, reportIssue } from "@/app/orders/actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { REPORT_WINDOW_HOURS } from "@/lib/order-status";

/** "Pesanan sudah diterima": the student finishes the order instead of waiting for the tenant. */
export function ConfirmReceivedButton({ orderId, delivery }: { orderId: string; delivery: boolean }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function confirm() {
    setAsking(false);
    setError(null);
    startTransition(async () => {
      const result = await confirmReceived(orderId);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsking(true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-green-600 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
      >
        <PackageCheck className="size-4" />
        {pending ? "Menyimpan…" : delivery ? "Pesanan sudah sampai" : "Pesanan sudah saya terima"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <ConfirmDialog
        open={asking}
        title="Sudah terima pesananmu?"
        body="Pesanan akan ditandai selesai. Tekan ini hanya jika makanannya sudah di tanganmu."
        confirmLabel="Ya, sudah"
        onConfirm={confirm}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

/**
 * After the tenant finishes an order the student can say it went wrong (never arrived,
 * wrong items…). Shows the report and whether the tenant has handled it.
 */
export function ReportIssue({
  orderId,
  canReport,
  reportedNote,
  resolved,
  chatUrl,
}: {
  orderId: string;
  /** still inside the report window and not reported yet */
  canReport: boolean;
  reportedNote: string | null;
  resolved: boolean;
  /** the shop's WhatsApp, with the order number filled in */
  chatUrl: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const chat = chatUrl && (
    <a
      href={chatUrl}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium text-green-700 hover:underline"
    >
      <MessageCircle className="size-3.5" /> Chat toko
    </a>
  );

  if (reportedNote !== null) {
    return resolved ? (
      <div className="flex items-start gap-2 rounded-lg bg-green-50 p-2 text-xs text-green-800">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
        <p>
          Kamu melaporkan: “{reportedNote}”. Tenant menandai laporanmu sudah ditangani.
        </p>
      </div>
    ) : (
      <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        <div className="space-y-1">
          <p>
            Kamu melaporkan: “{reportedNote}”. Tenant sudah diberi tahu dan menunggu untuk
            menanganinya.
          </p>
          {chat}
        </div>
      </div>
    );
  }

  if (!canReport) return null;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1 text-xs text-muted hover:text-red-600 hover:underline"
      >
        <AlertTriangle className="size-3.5" /> Pesanan tidak sampai atau ada masalah?
      </button>
    );
  }

  function send() {
    setError(null);
    startTransition(async () => {
      const result = await reportIssue(orderId, note);
      if (result.error) setError(result.error);
    });
  }

  return (
    <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3">
      <p className="text-sm font-medium">Laporkan masalah pesanan</p>
      <p className="text-xs text-muted">
        Tenant akan melihat laporanmu di dasbornya. Laporan bisa dikirim sampai{" "}
        {REPORT_WINDOW_HOURS} jam setelah pesanan selesai.
      </p>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        maxLength={500}
        placeholder="contoh: Pesanan ditandai selesai tapi tidak pernah sampai ke Gedung B"
        className="input text-sm"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || note.trim() === ""}
          onClick={send}
          className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:bg-red-300"
        >
          {pending ? "Mengirim…" : "Kirim laporan"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted hover:underline">
          Batal
        </button>
        <span className="text-xs">{chat}</span>
      </div>
    </div>
  );
}

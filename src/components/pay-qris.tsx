"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { QrCode, X } from "lucide-react";
import { markOrderPaid } from "@/app/orders/actions";
import { formatPrice } from "@/lib/format";

/**
 * "Bayar dengan QRIS" button and popup: the shop's QR, the exact amount, and a
 * "Saya sudah bayar" button. Payment isn't verified; the student keeps the proof.
 */
export function PayQris({
  orderId,
  shopName,
  qrUrl,
  total,
}: {
  orderId: string;
  shopName: string;
  qrUrl: string;
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function confirmPaid() {
    setError(null);
    startTransition(async () => {
      const result = await markOrderPaid(orderId);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600"
      >
        <QrCode className="size-4" /> Bayar dengan QRIS
      </button>

      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
      >
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl">Bayar dengan QRIS</h2>
              <p className="text-sm text-muted">{shopName}</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup"
              className="grid size-8 place-items-center rounded-full hover:bg-brand-50"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrUrl}
            alt={`QRIS ${shopName}`}
            className="mx-auto mt-4 aspect-square w-full max-w-72 rounded-xl border border-line bg-white object-contain"
          />

          <div className="mt-4 rounded-xl bg-brand-50 p-3 text-center">
            <p className="text-xs text-muted">Bayar tepat sebesar</p>
            <p className="text-3xl font-bold tabular-nums text-brand-700">{formatPrice(total)}</p>
          </div>

          <p className="mt-4 text-sm text-muted">
            Pesananmu sudah diterima tenant. Bayar sekarang, atau saat makananmu diterima.
          </p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>Scan QR di atas dengan aplikasi bank atau e-wallet.</li>
            <li>Bayar sesuai jumlah di atas.</li>
            <li>
              <b className="text-ink">Screenshot bukti bayarmu</b> dan tunjukkan ke tenant saat
              menerima pesanan.
            </li>
          </ol>

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <button
            type="button"
            disabled={pending}
            onClick={confirmPaid}
            className="mt-5 w-full rounded-xl bg-brand-500 py-2.5 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
          >
            {pending ? "Menyimpan…" : "Saya sudah bayar"}
          </button>
          <p className="mt-2 text-center text-xs text-muted">
            Pembayaran tidak dicek otomatis. Simpan buktinya sampai pesanan selesai.
          </p>
        </div>
      </dialog>
    </>
  );
}

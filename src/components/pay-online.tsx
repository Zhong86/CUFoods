"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, ImagePlus, Landmark, Loader2, QrCode, X } from "lucide-react";
import type { PaymentMethod, Tenant } from "@/lib/types";
import { submitPaymentProof } from "@/app/orders/actions";
import { formatPrice } from "@/lib/format";
import { IMAGE_ACCEPT, isImageFile, resizeImage } from "@/lib/resize-image";
import { PROOF_BUCKET } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";

const MAX_INPUT_BYTES = 15 * 1024 * 1024;

type PayShop = Pick<
  Tenant,
  "name" | "qris_image_url" | "bank_name" | "bank_account_number" | "bank_account_holder"
>;

/**
 * "Bayar" button and popup for a QRIS or transfer order: where to pay, the exact amount,
 * and the proof upload. Uploading the proof is what marks the order as paid; the shop
 * checks it on its dashboard.
 */
export function PayOnline({
  orderId,
  method,
  shop,
  total,
  reupload = false,
}: {
  orderId: string;
  method: Exclude<PaymentMethod, "cash">;
  shop: PayShop;
  total: number;
  /** a proof is already in: offer to replace it */
  reupload?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function pick(next: File) {
    setError(null);
    if (!isImageFile(next)) return setError("Pilih file gambar (screenshot).");
    if (next.size > MAX_INPUT_BYTES) return setError("Gambar terlalu besar (maks. 15 MB).");
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  function send() {
    if (!file) return setError("Unggah bukti bayarmu dulu.");
    setError(null);
    startTransition(async () => {
      try {
        // big enough to read the amount and reference number
        const blob = await resizeImage(file, 1600, 0.85);
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        const path = `${orderId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await createClient()
          .storage.from(PROOF_BUCKET)
          .upload(path, blob, { contentType: blob.type });
        if (uploadError) throw uploadError;
        const result = await submitPaymentProof(orderId, path);
        if (result.error) return setError(result.error);
        setOpen(false);
        setFile(null);
        setPreview(null);
      } catch {
        setError("Gagal mengunggah bukti. Coba lagi.");
      }
    });
  }

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(shop.bank_account_number!.replace(/\D/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard blocked: the number is on screen to copy by hand
    }
  }

  const Icon = method === "qris" ? QrCode : Landmark;
  const title = method === "qris" ? "Bayar dengan QRIS" : "Bayar dengan transfer";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          reupload
            ? "text-xs font-medium text-green-800 underline"
            : "inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600"
        }
      >
        {reupload ? (
          "Ganti bukti"
        ) : (
          <>
            <Icon className="size-4" /> Bayar & unggah bukti
          </>
        )}
      </button>

      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setOpen(false)}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
      >
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl">{title}</h2>
              <p className="text-sm text-muted">{shop.name}</p>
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

          {method === "qris" && shop.qris_image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={shop.qris_image_url}
              alt={`QRIS ${shop.name}`}
              className="mx-auto mt-4 aspect-square w-full max-w-64 rounded-xl border border-line bg-white object-contain"
            />
          )}
          {method === "transfer" && shop.bank_account_number && (
            <div className="mt-4 rounded-xl border border-line p-3">
              <p className="text-xs text-muted">{shop.bank_name}</p>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xl font-bold tracking-wide tabular-nums">
                  {shop.bank_account_number}
                </p>
                <button
                  type="button"
                  onClick={copyNumber}
                  className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs hover:border-brand-500"
                >
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copied ? "Disalin" : "Salin"}
                </button>
              </div>
              <p className="text-sm">a.n. {shop.bank_account_holder}</p>
            </div>
          )}

          <div className="mt-4 rounded-xl bg-brand-50 p-3 text-center">
            <p className="text-xs text-muted">Bayar tepat sebesar</p>
            <p className="text-3xl font-bold text-brand-700 tabular-nums">{formatPrice(total)}</p>
          </div>

          <p className="mt-4 text-sm font-medium">Bukti bayar</p>
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={pending}
            className="mt-1 grid min-h-28 w-full place-items-center overflow-hidden rounded-xl border border-dashed border-zinc-300 bg-zinc-50 hover:border-brand-500"
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="Bukti bayar" className="max-h-56 w-full object-contain" />
            ) : (
              <span className="flex flex-col items-center gap-1 p-4 text-sm text-zinc-500">
                <ImagePlus className="size-6" />
                Unggah screenshot bukti bayar
              </span>
            )}
          </button>
          <input
            ref={input}
            type="file"
            accept={IMAGE_ACCEPT}
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.[0]) pick(e.target.files[0]);
              e.target.value = "";
            }}
          />

          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
          <button
            type="button"
            disabled={pending || !file}
            onClick={send}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 py-2.5 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
          >
            {pending && <Loader2 className="size-4 animate-spin" />}
            {pending ? "Mengunggah…" : "Kirim bukti bayar"}
          </button>
          <p className="mt-2 text-center text-xs text-muted">
            Tenant akan mengecek bukti ini sebelum menyerahkan pesanan.
          </p>
        </div>
      </dialog>
    </>
  );
}

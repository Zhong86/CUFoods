"use client";

import { useEffect, useRef } from "react";
import { Clock, ShoppingBag, Store, X } from "lucide-react";

/** "Tentang CU Foods" shown as a centered popup (native <dialog>: Esc and backdrop close it). */
export function InfoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // clicking the dimmed backdrop (the dialog element itself) closes it
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl bg-white p-0 text-ink shadow-xl backdrop:bg-black/40 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-display text-2xl">Cara kerja CU Foods</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="grid size-8 place-items-center rounded-full hover:bg-brand-50"
          >
            <X className="size-4" />
          </button>
        </div>
        <ol className="mt-5 space-y-4">
          <Step Icon={Store} title="Pilih tenant">
            Pilih makan di tempat, ambil sendiri, atau diantar (sesuai yang disediakan tenant).
          </Step>
          <Step Icon={Clock} title="Pilih jam hari ini">
            Setiap tenant punya siklus tetap, misalnya tiap 30 menit. Slot yang sudah penuh tidak
            bisa dipilih.
          </Step>
          <Step Icon={ShoppingBag} title="Makanan siap tepat waktu">
            Pesananmu siap tepat di jam yang kamu pilih. Pantau statusnya di Pesanan saya, bayar
            langsung ke tenant.
          </Step>
        </ol>
        <p className="mt-6 text-xs text-muted">
          Punya usaha makanan di kampus? Daftar sebagai tenant, lalu admin akan menyetujui tokomu.
        </p>
      </div>
    </dialog>
  );
}

function Step({
  Icon,
  title,
  children,
}: {
  Icon: typeof Store;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Icon className="size-4" />
      </span>
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="text-sm text-muted">{children}</span>
      </span>
    </li>
  );
}

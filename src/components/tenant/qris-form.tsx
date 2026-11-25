"use client";

import { useActionState } from "react";
import { QrCode } from "lucide-react";
import { saveQris } from "@/app/dashboard/actions";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { ImageUpload } from "./image-upload";

export function QrisForm({ tenantId, initialUrl }: { tenantId: string; initialUrl: string | null }) {
  const [state, action, pending] = useActionState(saveQris, {});

  return (
    <form action={action} className="card space-y-3 p-5">
      <div className="flex items-start gap-3">
        <QrCode className="mt-0.5 size-5 shrink-0 text-brand-600" />
        <div>
          <h2 className="font-semibold">Pembayaran QRIS</h2>
          <p className="text-sm text-muted">
            Unggah kode QRIS tokomu. Mahasiswa menunjukkan bukti saat menerima
            pesanan. Kalau tidak diisi, artinya menggunakan cash.
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-56">
        <ImageUpload tenantId={tenantId} name="QRIS" initialUrl={initialUrl} qr />
      </div>
      <FormAlert state={state} />
      <SubmitButton pending={pending}>Simpan QRIS</SubmitButton>
    </form>
  );
}

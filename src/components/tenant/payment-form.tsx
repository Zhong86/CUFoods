"use client";

import { useActionState } from "react";
import { Landmark, QrCode } from "lucide-react";
import type { Tenant } from "@/lib/types";
import { savePayment } from "@/app/dashboard/actions";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { ImageUpload } from "./image-upload";

type PaymentDetails = Pick<
  Tenant,
  "qris_image_url" | "bank_name" | "bank_account_number" | "bank_account_holder"
>;

/** QRIS image and bank account: either lets students pay online and upload a proof. */
export function PaymentForm({ tenantId, initial }: { tenantId: string; initial: PaymentDetails }) {
  const [state, action, pending] = useActionState(savePayment, {});
  const value = (key: keyof PaymentDetails) => state.values?.[key] ?? initial[key] ?? "";

  return (
    <form action={action} className="card space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Pembayaran</h2>
        <p className="text-sm text-muted">
          Isi QRIS dan/atau rekening agar mahasiswa bisa bayar online. Mereka wajib mengunggah bukti
          bayar, yang bisa kamu cek di Dasbor. Kalau dikosongkan, hanya tunai.
        </p>
      </div>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <QrCode className="size-4 text-brand-600" /> QRIS
        </h3>
        <div className="mx-auto w-full max-w-56">
          <ImageUpload tenantId={tenantId} name="QRIS" initialUrl={initial.qris_image_url} qr />
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Landmark className="size-4 text-brand-600" /> Transfer bank
        </h3>
        <Field
          label="Bank / e-wallet"
          name="bank_name"
          defaultValue={value("bank_name")}
          placeholder="BCA, Mandiri, GoPay…"
          maxLength={40}
        />
        <Field
          label="Nomor rekening"
          name="bank_account_number"
          defaultValue={value("bank_account_number")}
          inputMode="numeric"
          placeholder="1234567890"
          maxLength={30}
        />
        <Field
          label="Atas nama"
          name="bank_account_holder"
          defaultValue={value("bank_account_holder")}
          placeholder="Nama pemilik rekening"
          maxLength={80}
        />
        <p className="text-xs text-muted">Kosongkan ketiganya untuk tidak menerima transfer.</p>
      </section>

      <FormAlert state={state} />
      <SubmitButton pending={pending}>Simpan pembayaran</SubmitButton>
    </form>
  );
}

function Field({
  label,
  ...input
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-xs text-muted">
      {label}
      <input {...input} className="input mt-1 text-sm text-ink" />
    </label>
  );
}

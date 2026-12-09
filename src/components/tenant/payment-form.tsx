"use client";

import { useActionState, useState } from "react";
import clsx from "clsx";
import { Banknote, Landmark, QrCode } from "lucide-react";
import type { ShopPayment } from "@/lib/tenant-form";
import { useSubmitWithoutReset } from "@/lib/use-submit-without-reset";
import { savePayment } from "@/app/dashboard/actions";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { ImageUpload } from "./image-upload";

/** Payment settings, on their own form in Pengaturan. */
export function PaymentForm({ tenantId, initial }: { tenantId: string; initial: ShopPayment }) {
  const [state, action, pending] = useActionState(savePayment, {});
  const submit = useSubmitWithoutReset(action);

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <h2 className="font-semibold">Pembayaran</h2>
      <input type="hidden" name="shop_id" value={tenantId} />
      <PaymentFields tenantId={tenantId} initial={initial} values={state.values} />
      <FormAlert state={state} />
      <SubmitButton pending={pending}>Simpan pembayaran</SubmitButton>
    </form>
  );
}

/**
 * Cash, QRIS and/or bank transfer: at least one. Online payments are proven with an
 * uploaded proof the shop checks on its dashboard; pre-orders are paid online only.
 * `tenantId` is null on the new-shop form: the QRIS image is then sent with the form.
 */
export function PaymentFields({
  tenantId,
  initial,
  values,
}: {
  tenantId: string | null;
  initial?: Partial<ShopPayment>;
  /** the form's values after a rejected submit */
  values?: Record<string, string>;
}) {
  const echoed = (key: string) => (values ? values[key] === "true" : undefined);
  const [cash, setCash] = useState(echoed("accepts_cash") ?? initial?.accepts_cash ?? true);
  const [qris, setQris] = useState(echoed("use_qris") ?? Boolean(initial?.qris_image_url));
  const [bank, setBank] = useState(echoed("use_bank") ?? Boolean(initial?.bank_account_number));
  const text = (key: keyof ShopPayment) => values?.[key] ?? String(initial?.[key] ?? "");
  const none = !cash && !qris && !bank;

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        Pilih minimal satu. Untuk QRIS dan transfer, mahasiswa mengunggah bukti bayar yang bisa kamu
        cek di Dasbor. Menu pre-order (PO) hanya bisa dibayar QRIS atau transfer.
      </p>
      <input type="hidden" name="accepts_cash" value={String(cash)} />
      <input type="hidden" name="use_qris" value={String(qris)} />
      <input type="hidden" name="use_bank" value={String(bank)} />

      <Option checked={cash} onChange={setCash} Icon={Banknote} title="Tunai">
        <p className="text-xs text-muted">Dibayar saat pesanan diterima. Tidak berlaku untuk PO.</p>
      </Option>

      <Option checked={qris} onChange={setQris} Icon={QrCode} title="QRIS">
        <div className="mx-auto w-full max-w-48">
          <ImageUpload
            tenantId={tenantId}
            name="QRIS"
            initialUrl={initial?.qris_image_url ?? null}
            qr
            fileName="qris_file"
          />
        </div>
      </Option>

      <Option checked={bank} onChange={setBank} Icon={Landmark} title="Transfer bank / e-wallet">
        <div className="space-y-2">
          <Field
            label="Bank / e-wallet"
            name="bank_name"
            defaultValue={text("bank_name")}
            placeholder="BCA, Mandiri, GoPay…"
            maxLength={40}
          />
          <Field
            label="Nomor rekening"
            name="bank_account_number"
            defaultValue={text("bank_account_number")}
            inputMode="numeric"
            placeholder="1234567890"
            maxLength={30}
          />
          <Field
            label="Atas nama"
            name="bank_account_holder"
            defaultValue={text("bank_account_holder")}
            placeholder="Nama pemilik rekening"
            maxLength={80}
          />
        </div>
      </Option>

      {none && <p className="text-xs text-red-600">Pilih minimal satu cara bayar.</p>}
    </div>
  );
}

/** One way to pay: a checkbox, and its details below while it is on. */
function Option({
  checked,
  onChange,
  Icon,
  title,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  Icon: typeof QrCode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={clsx(
        "rounded-xl border text-sm",
        checked ? "border-brand-500 bg-brand-50" : "border-line",
      )}
    >
      <label className="flex items-center justify-between gap-2 px-3 py-2">
        <span className="flex items-center gap-2 font-medium">
          <Icon className="size-4 text-brand-600" /> {title}
        </span>
        <input
          type="checkbox"
          className="size-4 accent-brand-500"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
      {/* hidden rather than unmounted, so an uploaded image or typed account is kept */}
      <div hidden={!checked} className="border-t border-brand-200 px-3 py-2">
        {children}
      </div>
    </div>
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

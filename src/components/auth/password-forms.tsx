"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { requestPasswordReset, updatePassword, type FormState } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";

const LINK_ERROR: FormState = {
  error: "Link atur ulang tidak valid atau sudah kedaluwarsa. Minta link baru di bawah.",
};

export function ForgotPasswordForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState(
    requestPasswordReset,
    params.get("error") === "link" ? LINK_ERROR : {},
  );
  return (
    <AuthCard
      title="Atur ulang kata sandi"
      subtitle="Kami akan mengirim link ke emailmu untuk membuat kata sandi baru."
      footer={
        <Link href="/login" className="text-brand-600 hover:underline">
          Kembali ke halaman masuk
        </Link>
      }
    >
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <SubmitButton pending={pending}>Kirim link</SubmitButton>
        <p className="text-center text-xs text-muted">
          Tidak ada email? Cek folder spam, atau kirim lagi setelah beberapa menit.
        </p>
      </form>
    </AuthCard>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});
  const [show, setShow] = useState(false);
  const type = show ? "text" : "password";
  return (
    <AuthCard title="Buat kata sandi baru" subtitle="Setelah disimpan, pakai kata sandi ini untuk masuk.">
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <Field
          label="Kata sandi baru"
          name="password"
          type={type}
          autoComplete="new-password"
          minLength={8}
          required
          hint="Minimal 8 karakter."
        />
        <Field label="Ulangi kata sandi" name="confirm" type={type} autoComplete="new-password" required />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Tampilkan kata sandi
        </label>
        <SubmitButton pending={pending}>Simpan kata sandi</SubmitButton>
      </form>
    </AuthCard>
  );
}

/** The reset page opened without a session: the link expired or was opened elsewhere. */
export function ExpiredResetLink() {
  return (
    <AuthCard
      title="Link sudah tidak berlaku"
      subtitle="Link atur ulang hanya bisa dipakai sekali dan berlaku sebentar."
      footer={
        <Link href="/login" className="text-brand-600 hover:underline">
          Kembali ke halaman masuk
        </Link>
      }
    >
      <Link
        href="/forgot-password"
        className="block w-full rounded-xl bg-brand-500 py-2.5 text-center font-semibold text-white hover:bg-brand-600"
      >
        Minta link baru
      </Link>
    </AuthCard>
  );
}

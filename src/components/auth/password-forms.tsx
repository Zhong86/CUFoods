"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset, updatePassword } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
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
      </form>
    </AuthCard>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});
  return (
    <AuthCard title="Buat kata sandi baru">
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <Field
          label="Kata sandi baru"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          hint="Minimal 8 karakter."
        />
        <Field
          label="Ulangi kata sandi"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
        />
        <SubmitButton pending={pending}>Simpan kata sandi</SubmitButton>
      </form>
    </AuthCard>
  );
}

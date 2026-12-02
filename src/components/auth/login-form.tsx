"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { login, type FormState } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";
import { ResendConfirmation } from "./resend-confirmation";

const LINK_ERROR: FormState = {
  error: "Link tidak valid atau sudah kedaluwarsa. Masuk atau minta link baru.",
};

export function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/";
  const [state, action, pending] = useActionState(
    login,
    params.get("error") === "link" ? LINK_ERROR : {},
  );

  return (
    <AuthCard
      title="Selamat datang kembali"
      subtitle="Masuk untuk memesan dari tenant kampus."
      footer={
        <>
          Belum punya akun?{" "}
          <Link
            href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="text-brand-600 hover:underline"
          >
            Daftar
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-3">
        <input type="hidden" name="next" value={next} />
        <FormAlert state={state} />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
        />
        <Field label="Kata sandi" name="password" type="password" autoComplete="current-password" required />
        <div className="text-right text-xs">
          <Link href="/forgot-password" className="text-brand-600 hover:underline">
            Lupa kata sandi?
          </Link>
        </div>
        <SubmitButton pending={pending}>Masuk</SubmitButton>
      </form>
      {/* outside the login form: its own action and fields */}
      {state.unconfirmed && (
        <div className="mt-4 border-t border-line pt-4">
          <ResendConfirmation {...state.unconfirmed} />
        </div>
      )}
    </AuthCard>
  );
}

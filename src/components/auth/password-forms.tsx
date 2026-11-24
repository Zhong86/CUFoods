"use client";

import { useActionState } from "react";
import Link from "next/link";
import { requestPasswordReset, updatePassword } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, {});
  return (
    <AuthCard
      title="Reset your password"
      subtitle="We'll email you a link to choose a new one."
      footer={
        <Link href="/login" className="text-brand-600 hover:underline">
          Back to login
        </Link>
      }
    >
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <SubmitButton pending={pending}>Send reset link</SubmitButton>
      </form>
    </AuthCard>
  );
}

export function ResetPasswordForm() {
  const [state, action, pending] = useActionState(updatePassword, {});
  return (
    <AuthCard title="Choose a new password">
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          hint="At least 8 characters."
        />
        <Field
          label="Confirm password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          required
        />
        <SubmitButton pending={pending}>Update password</SubmitButton>
      </form>
    </AuthCard>
  );
}

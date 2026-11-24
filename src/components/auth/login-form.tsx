"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { login, type FormState } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";

const LINK_ERROR: FormState = {
  error: "That link is invalid or has expired. Log in or request a new one.",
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
      title="Welcome back"
      subtitle="Log in to order from campus tenants."
      footer={
        <>
          New to CU Foods?{" "}
          <Link
            href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="text-brand-600 hover:underline"
          >
            Sign up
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
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <div className="text-right text-xs">
          <Link href="/forgot-password" className="text-brand-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        <SubmitButton pending={pending}>Log in</SubmitButton>
      </form>
    </AuthCard>
  );
}

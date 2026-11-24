"use client";

import { useActionState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { GraduationCap, Store } from "lucide-react";
import { signup } from "@/app/auth/actions";
import { AuthCard, Field, FormAlert, SubmitButton } from "./form-ui";

const ROLES = [
  { value: "student", label: "Student", hint: "Order food", Icon: GraduationCap },
  { value: "tenant", label: "Tenant", hint: "Sell food", Icon: Store },
] as const;

export function SignupForm() {
  const [state, action, pending] = useActionState(signup, {});

  // after a successful sign-up only the "check your email" message is shown
  if (state.message) {
    return (
      <AuthCard title="Check your email">
        <FormAlert state={state} />
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="text-brand-600 hover:underline">
            Back to login
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create an account"
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="text-brand-600 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-3">
        <FormAlert state={state} />
        <fieldset>
          <legend className="mb-1 text-sm font-medium">I am a…</legend>
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map(({ value, label, hint, Icon }) => (
              <label key={value} className="cursor-pointer">
                <input
                  type="radio"
                  name="role"
                  value={value}
                  defaultChecked={(state.values?.role ?? "student") === value}
                  className="peer sr-only"
                />
                <span
                  className={clsx(
                    "flex flex-col items-center gap-1 rounded-xl border border-line p-3 text-sm transition",
                    "peer-checked:border-brand-500 peer-checked:bg-brand-50 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-300",
                  )}
                >
                  <Icon className="size-5 text-brand-600" />
                  <span className="font-semibold">{label}</span>
                  <span className="text-xs text-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field
          label="Full name"
          name="full_name"
          autoComplete="name"
          required
          defaultValue={state.values?.full_name}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          hint="At least 8 characters."
        />
        <p className="text-xs text-muted">
          Tenant shops become visible to students after an admin approves them.
        </p>
        <SubmitButton pending={pending}>Sign up</SubmitButton>
      </form>
    </AuthCard>
  );
}

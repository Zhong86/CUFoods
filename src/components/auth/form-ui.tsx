import type { ReactNode } from "react";
import clsx from "clsx";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { FormState } from "@/app/auth/actions";

export function AuthCard({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="card mx-auto w-full max-w-sm p-6">
      <h1 className="font-display text-2xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      {!isSupabaseConfigured && (
        <p className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
          Supabase isn&apos;t connected yet: add your keys to <code>.env.local</code>.
        </p>
      )}
      <div className="mt-5">{children}</div>
      {footer && <div className="mt-5 text-center text-sm text-muted">{footer}</div>}
    </div>
  );
}

export function FormAlert({ state }: { state: FormState }) {
  if (!state.error && !state.message) return null;
  return (
    <p
      role={state.error ? "alert" : "status"}
      className={clsx(
        "rounded-lg p-3 text-sm",
        state.error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800",
      )}
    >
      {state.error ?? state.message}
    </p>
  );
}

export function Field({
  label,
  hint,
  ...input
}: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      <input {...input} className="input mt-1" />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-xl bg-brand-500 py-2.5 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
    >
      {pending ? "Please wait…" : children}
    </button>
  );
}

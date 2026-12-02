"use client";

import { useActionState } from "react";
import { resendConfirmation } from "@/app/auth/actions";
import { FormAlert } from "./form-ui";

/** "Kirim ulang link" for an account that hasn't confirmed its email yet. */
export function ResendConfirmation({ email, next }: { email: string; next: string }) {
  const [state, action, pending] = useActionState(resendConfirmation, {});

  return (
    <form action={action} className="space-y-2 text-center text-sm">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <FormAlert state={state} />
      <p className="text-muted">
        Tidak ada email?{" "}
        <button
          type="submit"
          disabled={pending}
          className="font-semibold text-brand-600 hover:underline disabled:opacity-60"
        >
          {pending ? "Mengirim…" : "Kirim ulang link"}
        </button>
      </p>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { updateProfile } from "@/app/auth/actions";
import { Field, FormAlert, SubmitButton } from "./form-ui";

export function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const [state, action, pending] = useActionState(updateProfile, {});
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      <Field
        label="Full name"
        name="full_name"
        autoComplete="name"
        required
        defaultValue={state.values?.full_name ?? fullName}
      />
      <Field
        label="Phone (WhatsApp)"
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="08xx…"
        defaultValue={state.values?.phone ?? phone}
        hint="Tenants use this to reach you about an order."
      />
      <SubmitButton pending={pending}>Save changes</SubmitButton>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { updateProfile } from "@/app/auth/actions";
import { Field, FormAlert, SubmitButton } from "./form-ui";

export function ProfileForm({
  fullName,
  phone,
  waNotify,
}: {
  fullName: string;
  phone: string;
  /** order updates on WhatsApp */
  waNotify: boolean;
}) {
  const [state, action, pending] = useActionState(updateProfile, {});
  const [notify, setNotify] = useState(waNotify);
  return (
    <form action={action} className="space-y-3">
      <FormAlert state={state} />
      <Field
        label="Nama lengkap"
        name="full_name"
        autoComplete="name"
        required
        defaultValue={state.values?.full_name ?? fullName}
      />
      <Field
        label="Nomor HP (WhatsApp)"
        name="phone"
        type="tel"
        autoComplete="tel"
        placeholder="08xx…"
        defaultValue={state.values?.phone ?? phone}
        hint="Tenant bisa menghubungimu di nomor ini."
      />
      <input type="hidden" name="wa_notify" value={String(notify)} />
      <label className="flex items-start justify-between gap-3 rounded-xl border border-line px-3 py-2 text-sm">
        <span>
          <span className="block font-medium">Kabar pesanan lewat WhatsApp</span>
          <span className="block text-xs text-muted">
            Saat pesananmu diterima, siap, dibatalkan, atau bukti bayarmu ditolak.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className="mt-1 size-4 shrink-0 accent-brand-500"
          checked={notify}
          onChange={(e) => setNotify(e.target.checked)}
        />
      </label>
      <SubmitButton pending={pending}>Simpan perubahan</SubmitButton>
    </form>
  );
}

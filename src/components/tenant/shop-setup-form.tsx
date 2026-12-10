"use client";

import { useActionState, useState } from "react";
import { createShop } from "@/app/dashboard/actions";
import { profileFromValues, type ShopSettings } from "@/lib/tenant-form";
import { useSubmitWithoutReset } from "@/lib/use-submit-without-reset";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { PaymentFields } from "./payment-form";
import { DEFAULT_SETTINGS, ProfileFields, SettingsFields } from "./shop-fields";

export function ShopSetupForm() {
  const [state, action, pending] = useActionState(createShop, {});
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);
  const submit = useSubmitWithoutReset(action);

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-2">
      {/* keyed on the error so what was typed comes back if the server rejects the form */}
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">1. Tentang tokomu</h2>
        <ProfileFields key={state.error} part="about" initial={profileFromValues(state.values)} />
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">2. Pembayaran</h2>
        <PaymentFields tenantId={null} values={state.values} />
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">3. Lokasi</h2>
        <ProfileFields
          key={`map${state.error}`}
          part="location"
          initial={profileFromValues(state.values)}
        />
      </section>
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">4. Cara menerima pesanan</h2>
        <SettingsFields value={settings} onChange={setSettings} />
        <p className="text-xs text-muted">Semua ini bisa diubah nanti.</p>
      </section>
      <div className="space-y-3 lg:col-span-2">
        <FormAlert state={state} />
        <SubmitButton pending={pending}>Buat toko saya</SubmitButton>
      </div>
    </form>
  );
}

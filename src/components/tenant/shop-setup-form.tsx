"use client";

import { useActionState, useState } from "react";
import { createShop } from "@/app/dashboard/actions";
import type { ShopSettings } from "@/lib/tenant-form";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { DEFAULT_SETTINGS, ProfileFields, SettingsFields } from "./shop-fields";

export function ShopSetupForm() {
  const [state, action, pending] = useActionState(createShop, {});
  const [settings, setSettings] = useState<ShopSettings>(DEFAULT_SETTINGS);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-2">
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">1. About your shop</h2>
        <ProfileFields
          // keep what was typed if the server rejects the form
          key={state.error}
          initial={{
            name: state.values?.name,
            slug: state.values?.slug,
            cuisine: state.values?.cuisine,
            location: state.values?.location,
            description: state.values?.description,
          }}
        />
      </section>
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">2. How you take orders</h2>
        <SettingsFields value={settings} onChange={setSettings} />
        <p className="text-xs text-muted">You can change all of this later.</p>
      </section>
      <div className="space-y-3 lg:col-span-2">
        <FormAlert state={state} />
        <SubmitButton pending={pending}>Create my shop</SubmitButton>
      </div>
    </form>
  );
}

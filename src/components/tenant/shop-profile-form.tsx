"use client";

import { useActionState } from "react";
import { updateShopProfile } from "@/app/dashboard/actions";
import { profileFromValues, type ShopProfile } from "@/lib/tenant-form";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { ProfileFields } from "./shop-fields";

export function ShopProfileForm({ shopId, initial }: { shopId: string; initial: ShopProfile }) {
  const [state, action, pending] = useActionState(updateShopProfile, {});
  const current = state.values ? { ...initial, ...profileFromValues(state.values) } : initial;

  return (
    <form action={action} className="card space-y-3 p-5">
      <h2 className="font-semibold">Detail toko</h2>
      <input type="hidden" name="shop_id" value={shopId} />
      <ProfileFields key={`${state.error}${state.message}`} initial={current} />
      <FormAlert state={state} />
      <SubmitButton pending={pending}>Simpan detail</SubmitButton>
    </form>
  );
}

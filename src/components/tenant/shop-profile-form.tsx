"use client";

import { useActionState } from "react";
import { updateShopProfile } from "@/app/dashboard/actions";
import type { ShopProfile } from "@/lib/tenant-form";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { ProfileFields } from "./shop-fields";

export function ShopProfileForm({ initial }: { initial: ShopProfile }) {
  const [state, action, pending] = useActionState(updateShopProfile, {});
  const current = state.values ? { ...initial, ...state.values } : initial;

  return (
    <form action={action} className="card space-y-3 p-5">
      <h2 className="font-semibold">Shop details</h2>
      <ProfileFields key={`${state.error}${state.message}`} initial={current} />
      <FormAlert state={state} />
      <SubmitButton pending={pending}>Save details</SubmitButton>
    </form>
  );
}

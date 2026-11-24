import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShopSetupForm } from "@/components/tenant/shop-setup-form";
import { requireRole } from "@/lib/auth";
import { getOwnedTenant } from "@/lib/tenants";

export default function ShopSetupPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl">Set up your shop</h1>
        <p className="text-muted">
          Tell students about your food and how you take orders. An admin approves new shops
          before they go live.
        </p>
      </div>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  const user = await requireRole(["tenant"], "/dashboard/setup");
  if (await getOwnedTenant(user.id)) redirect("/dashboard");
  return <ShopSetupForm />;
}

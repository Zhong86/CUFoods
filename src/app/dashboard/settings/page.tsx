import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShopSettingsView } from "@/components/tenant/shop-settings-view";
import { requireRole } from "@/lib/auth";
import { getOwnedTenant } from "@/lib/tenants";

export default function ShopSettingsPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <ShopSettings />
    </Suspense>
  );
}

async function ShopSettings() {
  const user = await requireRole(["tenant"], "/dashboard/settings");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-muted">{tenant.name}</p>
        <h1 className="font-display text-3xl">Pengaturan toko</h1>
      </header>
      <ShopSettingsView tenant={tenant} />
    </div>
  );
}

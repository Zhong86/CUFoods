import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ShopSettingsView } from "@/components/tenant/shop-settings-view";
import { requireRole } from "@/lib/auth";
import { getTenantById } from "@/lib/tenants";

export default function AdminShopSettingsPage({ params }: PageProps<"/admin/tenants/[id]">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Settings params={params} />
    </Suspense>
  );
}

async function Settings({ params }: Pick<PageProps<"/admin/tenants/[id]">, "params">) {
  await requireRole(["admin"], "/admin/tenants");
  const tenant = await getTenantById((await params).id);
  if (!tenant) notFound();
  return <ShopSettingsView tenant={tenant} />;
}

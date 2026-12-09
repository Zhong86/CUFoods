import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ShopMenuView } from "@/components/tenant/shop-menu-view";
import { requireRole } from "@/lib/auth";
import { getTenantById } from "@/lib/tenants";

export default function AdminShopMenuPage({ params }: PageProps<"/admin/tenants/[id]/menu">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Menu params={params} />
    </Suspense>
  );
}

async function Menu({ params }: Pick<PageProps<"/admin/tenants/[id]/menu">, "params">) {
  await requireRole(["admin"], "/admin/tenants");
  const tenant = await getTenantById((await params).id);
  if (!tenant) notFound();
  return <ShopMenuView tenant={tenant} settingsHref={`/admin/tenants/${tenant.id}`} />;
}

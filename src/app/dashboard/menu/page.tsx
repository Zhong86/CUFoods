import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MenuManager } from "@/components/tenant/menu-manager";
import { requireRole } from "@/lib/auth";
import { getMenuItems, getOwnedTenant } from "@/lib/tenants";

export default function MenuPage() {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Menu />
    </Suspense>
  );
}

async function Menu() {
  const user = await requireRole(["tenant"], "/dashboard/menu");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  const items = await getMenuItems(tenant.id);
  return <MenuManager tenantId={tenant.id} items={items} />;
}

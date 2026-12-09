import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShopMenuView } from "@/components/tenant/shop-menu-view";
import { requireRole } from "@/lib/auth";
import { getOwnedTenant } from "@/lib/tenants";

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
  return <ShopMenuView tenant={tenant} />;
}

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MenuManager } from "@/components/tenant/menu-manager";
import { requireRole } from "@/lib/auth";
import { getMenuItems, getOwnedTenant, getPoSold } from "@/lib/tenants";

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

  const [items, poSold] = await Promise.all([getMenuItems(tenant.id), getPoSold(tenant.id)]);
  return (
    <MenuManager
      shop={{
        id: tenant.id,
        open_time: tenant.open_time,
        close_time: tenant.close_time,
        paysOnline: Boolean(tenant.qris_image_url || tenant.bank_account_number),
      }}
      items={items}
      poSold={poSold}
    />
  );
}

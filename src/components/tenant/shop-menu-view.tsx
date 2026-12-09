import { MenuManager } from "@/components/tenant/menu-manager";
import type { Tenant } from "@/lib/types";
import { getMenuItems, getPoSold } from "@/lib/tenants";

/** A shop's menu editor: in its owner's Menu page, and for an admin managing it. */
export async function ShopMenuView({
  tenant,
  settingsHref,
}: {
  tenant: Tenant;
  /** where "Atur pembayaran" leads (the owner's Pengaturan by default) */
  settingsHref?: string;
}) {
  const [items, poSold] = await Promise.all([getMenuItems(tenant.id), getPoSold(tenant.id)]);
  return (
    <MenuManager
      shop={{
        id: tenant.id,
        open_time: tenant.open_time,
        close_time: tenant.close_time,
        paysOnline: Boolean(tenant.qris_image_url || tenant.bank_account_number),
        settingsHref,
      }}
      items={items}
      poSold={poSold}
    />
  );
}

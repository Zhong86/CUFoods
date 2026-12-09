// Which shop a dashboard action changes. Server-only (reads the session).
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Tenant } from "./types";
import { getCurrentUser } from "./auth";
import { getOwnedTenant, getTenantById } from "./tenants";

/**
 * A tenant's own shop, or for an admin the shop picked in /admin/tenants (`shopId`, from
 * the form's `shop_id` or the call). A tenant's `shopId` is ignored, and RLS checks
 * every write again.
 */
export async function actingShop(shopId: unknown, next = "/dashboard"): Promise<Tenant> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${next}`);
  if (user.role === "admin" && typeof shopId === "string" && shopId) {
    const tenant = await getTenantById(shopId);
    if (!tenant) redirect("/admin/tenants");
    return tenant;
  }
  if (user.role !== "tenant") redirect("/account");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");
  return tenant;
}

/** Refresh the pages that show a shop's settings and menu: its owner's and the admin's. */
export function revalidateShop(shopId: string) {
  revalidatePath("/dashboard", "layout");
  revalidatePath(`/admin/tenants/${shopId}`, "layout");
}

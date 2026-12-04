import { Suspense } from "react";
import { TenantAlerts } from "@/components/tenant/tenant-alerts";
import { formatPoPickup, isPreOrder } from "@/lib/pre-order";
import { getCurrentUser } from "@/lib/auth";
import { getOwnedTenant } from "@/lib/tenants";

// Alerts live in the layout so a tenant hears new orders on every dashboard page.
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <>
      <Suspense fallback={null}>
        <Alerts />
      </Suspense>
      {children}
    </>
  );
}

async function Alerts() {
  const user = await getCurrentUser();
  if (user?.role !== "tenant") return null;
  const tenant = await getOwnedTenant(user.id);
  // no shop yet (setup page): nothing to alert about
  if (!tenant) return null;
  return (
    <TenantAlerts
      shop={{
        id: tenant.id,
        name: tenant.name,
        openTime: tenant.open_time,
        closeTime: tenant.close_time,
        closedWeekdays: tenant.closed_weekdays,
        preOrder: isPreOrder(tenant) ? formatPoPickup(tenant) : null,
      }}
    />
  );
}

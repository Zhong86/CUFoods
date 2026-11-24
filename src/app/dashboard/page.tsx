import { TenantSettings } from "@/components/tenant-settings";
import { mockBookings, tenants } from "@/lib/mock-data";

// TODO: load the signed-in owner's tenant from Supabase instead of mock data.
export default function DashboardPage() {
  const tenant = tenants[0];
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm text-muted">Tenant dashboard</p>
        <h1 className="text-2xl font-bold">{tenant.name}</h1>
      </div>
      <TenantSettings initial={tenant} bookings={mockBookings(tenant)} />
    </div>
  );
}

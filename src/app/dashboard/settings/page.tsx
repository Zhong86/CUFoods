import { Suspense } from "react";
import { redirect } from "next/navigation";
import { TenantSettings } from "@/components/tenant-settings";
import { ShopProfileForm } from "@/components/tenant/shop-profile-form";
import { PaymentForm } from "@/components/tenant/payment-form";
import { ShopStatus } from "@/components/tenant/shop-status";
import { requireRole } from "@/lib/auth";
import {
  getOwnedTenant,
  getPoSold,
  getSlotQuotas,
  getTodayBookings,
  getUnfinishedByOption,
} from "@/lib/tenants";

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

  const [bookings, quotas, inUse, poSold] = await Promise.all([
    getTodayBookings(tenant.id),
    getSlotQuotas(tenant.id),
    getUnfinishedByOption(tenant.id),
    getPoSold(tenant.id),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm text-muted">{tenant.name}</p>
        <h1 className="font-display text-3xl">Pengaturan toko</h1>
      </header>

      <ShopStatus tenant={tenant} />

      <TenantSettings
        initial={tenant}
        bookings={bookings}
        quotas={quotas}
        inUse={inUse}
        poSold={poSold}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <ShopProfileForm
          initial={{
            name: tenant.name,
            slug: tenant.slug,
            cuisine: tenant.cuisine,
            location: tenant.location,
            description: tenant.description,
            address: tenant.address,
            latitude: tenant.latitude,
            longitude: tenant.longitude,
            contact_phone: tenant.contact_phone,
          }}
        />
        <PaymentForm
          tenantId={tenant.id}
          initial={{
            qris_image_url: tenant.qris_image_url,
            bank_name: tenant.bank_name ?? null,
            bank_account_number: tenant.bank_account_number ?? null,
            bank_account_holder: tenant.bank_account_holder ?? null,
          }}
        />
      </div>
    </div>
  );
}

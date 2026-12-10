import { TenantSettings } from "@/components/tenant-settings";
import { ShopProfileForm } from "@/components/tenant/shop-profile-form";
import { PaymentForm } from "@/components/tenant/payment-form";
import { ShopStatus } from "@/components/tenant/shop-status";
import type { Tenant } from "@/lib/types";
import { getSlotQuotas, getTodayBookings, getUnfinishedByOption } from "@/lib/tenants";

/** A shop's whole settings page: in its owner's Pengaturan, and for an admin managing it. */
export async function ShopSettingsView({ tenant }: { tenant: Tenant }) {
  const [bookings, quotas, inUse] = await Promise.all([
    getTodayBookings(tenant.id),
    getSlotQuotas(tenant.id),
    getUnfinishedByOption(tenant.id),
  ]);

  return (
    <>
      <ShopStatus tenant={tenant} />

      <TenantSettings initial={tenant} bookings={bookings} quotas={quotas} inUse={inUse} />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <ShopProfileForm
          shopId={tenant.id}
          initial={{
            name: tenant.name,
            slug: tenant.slug,
            location: tenant.location,
            description: tenant.description,
            address: tenant.address,
            latitude: tenant.latitude,
            longitude: tenant.longitude,
            contact_phone: tenant.contact_phone,
            wa_notify: tenant.wa_notify ?? true,
          }}
        />
        <PaymentForm
          tenantId={tenant.id}
          initial={{
            accepts_cash: tenant.accepts_cash ?? true,
            qris_image_url: tenant.qris_image_url,
            bank_name: tenant.bank_name ?? null,
            bank_account_number: tenant.bank_account_number ?? null,
            bank_account_holder: tenant.bank_account_holder ?? null,
          }}
        />
      </div>
    </>
  );
}

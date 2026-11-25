import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ShopSetupForm } from "@/components/tenant/shop-setup-form";
import { requireRole } from "@/lib/auth";
import { getOwnedTenant } from "@/lib/tenants";

export default function ShopSetupPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl">Siapkan tokomu</h1>
        <p className="text-muted">
          Ceritakan makananmu dan cara kamu menerima pesanan. Admin akan menyetujui toko baru
          sebelum tampil.
        </p>
      </div>
      <Suspense fallback={<div className="card h-96 animate-pulse" />}>
        <Gate />
      </Suspense>
    </div>
  );
}

async function Gate() {
  const user = await requireRole(["tenant"], "/dashboard/setup");
  if (await getOwnedTenant(user.id)) redirect("/dashboard");
  return <ShopSetupForm />;
}

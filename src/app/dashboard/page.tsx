import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Clock, ExternalLink, PauseCircle } from "lucide-react";
import { setShopOpen } from "./actions";
import { TenantSettings } from "@/components/tenant-settings";
import { ShopProfileForm } from "@/components/tenant/shop-profile-form";
import { requireRole } from "@/lib/auth";
import { getOwnedTenant, getTodayBookings } from "@/lib/tenants";
import type { Tenant } from "@/lib/types";

export default function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: Pick<PageProps<"/dashboard">, "searchParams">) {
  const user = await requireRole(["tenant", "admin"], "/dashboard");

  if (user.role === "admin") {
    return (
      <div className="card mx-auto max-w-md p-6 text-center">
        <p>Admins don&apos;t run a shop.</p>
        <Link href="/admin" className="mt-3 inline-block text-brand-600 hover:underline">
          Go to tenant approvals
        </Link>
      </div>
    );
  }

  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");

  const [bookings, { created }] = await Promise.all([getTodayBookings(tenant.id), searchParams]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">Tenant dashboard</p>
          <h1 className="font-display text-3xl">{tenant.name}</h1>
        </div>
        {tenant.is_approved && (
          <Link
            href={`/tenants/${tenant.slug}`}
            className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"
          >
            View public page <ExternalLink className="size-3.5" />
          </Link>
        )}
      </header>

      {created && (
        <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">
          Your shop is created. Next, an admin reviews it before students can see it.
        </p>
      )}

      <ShopStatus tenant={tenant} />

      <TenantSettings initial={tenant} bookings={bookings} />

      <div className="max-w-2xl">
        <ShopProfileForm
          initial={{
            name: tenant.name,
            slug: tenant.slug,
            cuisine: tenant.cuisine,
            location: tenant.location,
            description: tenant.description,
          }}
        />
      </div>
    </div>
  );
}

function ShopStatus({ tenant }: { tenant: Tenant }) {
  const status = !tenant.is_approved
    ? {
        Icon: Clock,
        tone: "bg-amber-50 text-amber-900",
        title: "Waiting for approval",
        body: "An admin needs to approve your shop before students can see it. You can set everything up in the meantime.",
      }
    : tenant.is_active
      ? {
          Icon: CheckCircle2,
          tone: "bg-green-50 text-green-900",
          title: "Open for orders",
          body: "Students can see your shop and book slots.",
        }
      : {
          Icon: PauseCircle,
          tone: "bg-zinc-100 text-zinc-800",
          title: "Closed",
          body: "Your shop is hidden and not taking orders.",
        };

  return (
    <section className={`flex flex-wrap items-center gap-3 rounded-2xl p-4 ${status.tone}`}>
      <status.Icon className="size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{status.title}</p>
        <p className="text-sm opacity-80">{status.body}</p>
      </div>
      {tenant.is_approved && (
        <form action={setShopOpen.bind(null, !tenant.is_active)}>
          <button
            type="submit"
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold shadow-sm hover:bg-zinc-50"
          >
            {tenant.is_active ? "Close shop" : "Open shop"}
          </button>
        </form>
      )}
    </section>
  );
}

import { Suspense } from "react";
import Link from "next/link";
import { setTenantApproval } from "./actions";
import { requireRole } from "@/lib/auth";
import { offeredFulfillments, FULFILLMENT_OPTIONS } from "@/lib/scheduling";
import { getAllTenantsForAdmin, type TenantWithOwner } from "@/lib/tenants";

export default function AdminPage() {
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl">Tenant approvals</h1>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Approvals />
      </Suspense>
    </div>
  );
}

async function Approvals() {
  await requireRole(["admin"], "/admin");
  const tenants = await getAllTenantsForAdmin();
  const pending = tenants.filter((t) => !t.is_approved);
  const approved = tenants.filter((t) => t.is_approved);

  return (
    <>
      <section className="space-y-3">
        <h2 className="font-semibold">Waiting for approval ({pending.length})</h2>
        {pending.length === 0 ? (
          <p className="card p-5 text-sm text-muted">No shops waiting. 🎉</p>
        ) : (
          pending.map((t) => <TenantRow key={t.id} tenant={t} />)
        )}
      </section>
      <section className="space-y-3">
        <h2 className="font-semibold">Approved ({approved.length})</h2>
        {approved.map((t) => (
          <TenantRow key={t.id} tenant={t} />
        ))}
      </section>
    </>
  );
}

function TenantRow({ tenant }: { tenant: TenantWithOwner }) {
  const options = offeredFulfillments(tenant)
    .map((f) => FULFILLMENT_OPTIONS.find((o) => o.value === f)!.label)
    .join(", ");

  return (
    <article className="card flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {tenant.name}
          {tenant.is_approved && !tenant.is_active && (
            <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-muted">closed</span>
          )}
        </p>
        <p className="text-sm text-muted">
          {[tenant.cuisine, tenant.location].filter(Boolean).join(" · ") || "No details yet"}
        </p>
        <p className="mt-1 text-xs text-muted">
          Owner: {tenant.owner?.full_name ?? "Unknown"}
          {tenant.owner?.phone && ` · ${tenant.owner.phone}`} · {options} · every{" "}
          {tenant.slot_interval_minutes} min, max {tenant.slot_quota}/slot ·{" "}
          {tenant.open_time}–{tenant.close_time}
        </p>
        {tenant.description && <p className="mt-1 text-sm">{tenant.description}</p>}
      </div>
      <div className="flex items-center gap-2">
        {tenant.is_approved && (
          <Link href={`/tenants/${tenant.slug}`} className="text-sm text-brand-600 hover:underline">
            View
          </Link>
        )}
        <form action={setTenantApproval.bind(null, tenant.id, !tenant.is_approved)}>
          <button
            type="submit"
            className={
              tenant.is_approved
                ? "rounded-lg border border-line px-3 py-1.5 text-sm hover:border-red-400 hover:text-red-600"
                : "rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600"
            }
          >
            {tenant.is_approved ? "Revoke" : "Approve"}
          </button>
        </form>
      </div>
    </article>
  );
}

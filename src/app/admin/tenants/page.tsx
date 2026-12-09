import { Suspense } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { getAllTenantsForAdmin } from "@/lib/tenants";

export default function AdminShopsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl">Kelola toko</h1>
        <p className="text-muted">
          Pilih toko untuk mengubah pengaturan, pembayaran dan menunya, seperti pemiliknya.
        </p>
      </div>
      <Suspense fallback={<div className="card h-64 animate-pulse" />}>
        <Shops />
      </Suspense>
    </div>
  );
}

async function Shops() {
  await requireRole(["admin"], "/admin/tenants");
  const tenants = await getAllTenantsForAdmin();
  if (tenants.length === 0) {
    return <p className="card p-6 text-center text-sm text-muted">Belum ada toko.</p>;
  }

  return (
    <ul className="card divide-y divide-line">
      {[...tenants]
        .sort((a, b) => a.name.localeCompare(b.name, "id"))
        .map((t) => (
          <li key={t.id}>
            <Link
              href={`/admin/tenants/${t.id}`}
              className="flex items-center gap-3 p-4 hover:bg-brand-50"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{t.name}</span>
                <span className="block truncate text-xs text-muted">
                  {t.owner?.full_name ?? "Pemilik tidak diketahui"}
                  {t.location && ` · ${t.location}`}
                </span>
              </span>
              <span className="shrink-0 text-xs text-muted">
                {!t.is_approved ? "Menunggu persetujuan" : t.is_active ? "Buka" : "Tutup"}
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
    </ul>
  );
}

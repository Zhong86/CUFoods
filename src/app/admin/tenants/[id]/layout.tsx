import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { ShopPicker } from "@/components/admin/shop-picker";
import { requireRole } from "@/lib/auth";
import { getAllTenantsForAdmin } from "@/lib/tenants";

// An admin managing one shop: which shop, and its Pengaturan / Menu tabs.
export default function AdminShopLayout({ children, params }: LayoutProps<"/admin/tenants/[id]">) {
  return (
    <div className="space-y-6">
      <Suspense fallback={<div className="card h-24 animate-pulse" />}>
        <Header params={params} />
      </Suspense>
      {children}
    </div>
  );
}

async function Header({ params }: Pick<LayoutProps<"/admin/tenants/[id]">, "params">) {
  await requireRole(["admin"], "/admin/tenants");
  const { id } = await params;
  const tenants = await getAllTenantsForAdmin();
  const shop = tenants.find((t) => t.id === id);
  if (!shop) notFound();

  return (
    <header className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <Link href="/admin/tenants" className="text-sm text-muted hover:text-ink">
            ← Kelola toko
          </Link>
          <h1 className="font-display truncate text-3xl">{shop.name}</h1>
          <p className="text-sm text-muted">
            Pemilik: {shop.owner?.full_name ?? "tidak diketahui"}
            {shop.owner?.phone && ` · ${shop.owner.phone}`}
          </p>
        </div>
        {shop.is_approved && (
          <Link
            href={`/tenants/${shop.slug}`}
            className="inline-flex items-center gap-1 text-sm text-brand-600 hover:underline"
          >
            Lihat halaman toko <ExternalLink className="size-3.5" />
          </Link>
        )}
      </div>
      <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
        Kamu mengubah toko ini sebagai admin. Perubahan langsung berlaku, sama seperti jika
        pemiliknya yang mengubah.
      </p>
      <ShopPicker
        shopId={shop.id}
        shops={[...tenants]
          .sort((a, b) => a.name.localeCompare(b.name, "id"))
          .map((t) => ({ id: t.id, name: t.name, is_approved: t.is_approved }))}
      />
    </header>
  );
}

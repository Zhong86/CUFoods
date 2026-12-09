import { CheckCircle2, Clock, PauseCircle } from "lucide-react";
import { setShopOpen } from "@/app/dashboard/actions";
import type { Tenant } from "@/lib/types";

export function shopStatus(tenant: Tenant) {
  if (!tenant.is_approved) {
    return {
      Icon: Clock,
      tone: "bg-amber-50 text-amber-900",
      title: "Menunggu persetujuan",
      body: "Admin perlu menyetujui tokomu sebelum mahasiswa bisa melihatnya. Sambil menunggu, kamu bisa menyiapkan semuanya.",
    };
  }
  return tenant.is_active
    ? {
        Icon: CheckCircle2,
        tone: "bg-green-50 text-green-900",
        title: "Buka, menerima pesanan",
        body: "Mahasiswa bisa melihat tokomu dan memesan slot.",
      }
    : {
        Icon: PauseCircle,
        tone: "bg-zinc-100 text-zinc-800",
        title: "Tutup",
        body: "Tokomu disembunyikan dan tidak menerima pesanan.",
      };
}

export function ShopStatus({ tenant }: { tenant: Tenant }) {
  const status = shopStatus(tenant);
  return (
    <section className={`flex flex-wrap items-center gap-3 rounded-2xl p-4 ${status.tone}`}>
      <status.Icon className="size-6 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{status.title}</p>
        <p className="text-sm opacity-80">{status.body}</p>
      </div>
      {tenant.is_approved && (
        <form action={setShopOpen.bind(null, !tenant.is_active, tenant.id)}>
          <button
            type="submit"
            className="rounded-lg bg-white px-3 py-1.5 text-sm font-semibold shadow-sm hover:bg-zinc-50"
          >
            {tenant.is_active ? "Tutup toko" : "Buka toko"}
          </button>
        </form>
      )}
    </section>
  );
}

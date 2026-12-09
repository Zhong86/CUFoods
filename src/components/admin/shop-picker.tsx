"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";

/**
 * At the top of an admin's shop pages: switch to another shop (staying on the same
 * tab), and switch between its settings and its menu.
 */
export function ShopPicker({
  shopId,
  shops,
}: {
  shopId: string;
  shops: { id: string; name: string; is_approved: boolean }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const onMenu = pathname.endsWith("/menu");
  const base = `/admin/tenants/${shopId}`;
  const tabs = [
    { href: base, label: "Pengaturan", active: !onMenu },
    { href: `${base}/menu`, label: "Menu", active: onMenu },
  ];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <label className="flex min-w-0 items-center gap-2 text-sm">
        <span className="shrink-0 text-muted">Toko</span>
        <select
          value={shopId}
          onChange={(e) => router.push(`/admin/tenants/${e.target.value}${onMenu ? "/menu" : ""}`)}
          className="input min-w-0 py-1.5 text-sm font-medium"
        >
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {!s.is_approved && " (menunggu persetujuan)"}
            </option>
          ))}
        </select>
      </label>
      <nav className="flex gap-1 rounded-xl bg-white p-1 shadow-sm" aria-label="Bagian toko">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={clsx(
              "rounded-lg px-3 py-1.5 text-sm font-medium",
              t.active ? "bg-brand-500 text-white" : "text-muted hover:text-ink",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

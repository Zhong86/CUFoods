"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

const TABS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/orders", label: "Orders" },
  { href: "/dashboard/menu", label: "Menu" },
];

export function DashboardTabs() {
  const pathname = usePathname();
  // setup is a one-off flow before the shop exists
  if (pathname.startsWith("/dashboard/setup")) return null;

  return (
    <nav className="mb-6 flex gap-1 border-b border-line">
      {TABS.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={clsx(
              "-mb-px border-b-2 px-4 py-2 text-sm",
              active
                ? "border-brand-500 font-semibold text-brand-600"
                : "border-transparent text-muted hover:text-ink",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

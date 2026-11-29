"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Info, ShoppingBag } from "lucide-react";
import type { Role } from "@/lib/types";
import { useCart } from "./cart-provider";
import { InfoDialog } from "./info-dialog";
import { UserMenu } from "./auth/user-menu";

interface NavUser {
  name: string;
  email: string;
  role: Role;
}

const LINKS: Record<Role | "guest", { href: string; label: string; exact?: boolean; tour?: string }[]> = {
  guest: [{ href: "/", label: "Makanan" }],
  student: [{ href: "/", label: "Makanan" }],
  tenant: [
    { href: "/dashboard", label: "Dasbor", exact: true },
    { href: "/dashboard/menu", label: "Menu", tour: "nav-menu" },
    { href: "/dashboard/history", label: "Riwayat", tour: "nav-history" },
    { href: "/dashboard/settings", label: "Pengaturan", tour: "nav-settings" },
  ],
  admin: [
    { href: "/", label: "Makanan" },
    { href: "/admin", label: "Persetujuan" },
  ],
};

function isActive(pathname: string, href: string, exact?: boolean) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/tenants");
  return exact ? pathname === href : pathname.startsWith(href);
}

/** Links, cart and account area of the navbar, depending on who is signed in. */
export function NavContent({ user }: { user: NavUser | null }) {
  const pathname = usePathname();
  const { itemCount } = useCart();
  const [infoOpen, setInfoOpen] = useState(false);
  const role = user?.role ?? "guest";

  return (
    <>
      <nav className="flex flex-1 items-center gap-0.5 overflow-x-auto text-sm [scrollbar-width:none] sm:ml-6 sm:gap-4">
        {LINKS[role].map((link) => (
          <Link
            key={link.href}
            href={link.href}
            data-tour={link.tour}
            className={clsx(
              "rounded-full px-2.5 py-1.5 whitespace-nowrap transition-colors sm:px-3",
              isActive(pathname, link.href, link.exact)
                ? "bg-brand-50 font-semibold text-brand-600"
                : "hover:text-brand-600",
            )}
          >
            {link.label}
          </Link>
        ))}
      </nav>

      {/* tenants sell rather than order, so no cart for them */}
      {role !== "tenant" && (
        <Link
          href="/checkout"
          aria-label="Keranjang"
          className="relative grid size-9 shrink-0 place-items-center rounded-full hover:bg-brand-50"
        >
          <ShoppingBag className="size-5" />
          {itemCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-brand-500 text-[10px] font-bold text-white">
              {itemCount}
            </span>
          )}
        </Link>
      )}

      {user ? (
        <UserMenu name={user.name} email={user.email} role={user.role} />
      ) : (
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setInfoOpen(true)}
            aria-label="Info"
            className="grid size-9 place-items-center rounded-full hover:bg-brand-50"
          >
            <Info className="size-5" />
          </button>
          <Link href="/login" className="text-sm whitespace-nowrap hover:text-brand-600">
            Masuk
          </Link>
          <Link
            href="/signup"
            className="hidden rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white hover:bg-brand-600 sm:inline-block"
          >
            Daftar
          </Link>
          <InfoDialog open={infoOpen} onClose={() => setInfoOpen(false)} />
        </div>
      )}
    </>
  );
}

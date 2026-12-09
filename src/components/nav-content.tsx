"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";
import { Info, ShoppingBag } from "lucide-react";
import type { Role } from "@/lib/types";
import { useCart } from "./cart-provider";
import { BuyerTour, startBuyerTour } from "./buyer-tour";
import { UserMenu } from "./auth/user-menu";

interface NavUser {
  name: string;
  email: string;
  role: Role;
}

const LINKS: Record<Role | "guest", { href: string; label: string; exact?: boolean; tour?: string }[]> = {
  // guests are sent to log in first, then land on their orders
  guest: [
    { href: "/", label: "Makanan" },
    { href: "/orders", label: "Pesanan saya", tour: "nav-orders" },
  ],
  student: [
    { href: "/", label: "Makanan" },
    { href: "/orders", label: "Pesanan saya", tour: "nav-orders" },
  ],
  tenant: [
    { href: "/dashboard", label: "Dasbor", exact: true },
    { href: "/dashboard/menu", label: "Menu", tour: "nav-menu" },
    { href: "/dashboard/history", label: "Riwayat", tour: "nav-history" },
    { href: "/dashboard/settings", label: "Pengaturan", tour: "nav-settings" },
  ],
  admin: [
    { href: "/", label: "Makanan" },
    { href: "/orders", label: "Pesanan saya", tour: "nav-orders" },
    { href: "/admin", label: "Persetujuan", exact: true },
    { href: "/admin/tenants", label: "Kelola toko" },
    { href: "/admin/monitoring", label: "Monitoring" },
  ],
};

function isActive(pathname: string, href: string, exact?: boolean) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/tenants");
  return exact ? pathname === href : pathname.startsWith(href);
}

/** Links, cart and account area of the navbar, depending on who is signed in. */
export function NavContent({ user }: { user: NavUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount } = useCart();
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
            {/* "Pesanan saya" shortens to "Pesanan" on phones so the bar fits */}
            {link.label.replace(/ saya$/, "")}
            {link.label.endsWith(" saya") && <span className="hidden sm:inline"> saya</span>}
          </Link>
        ))}
      </nav>

      {/* tenants sell rather than order, so no cart for them */}
      {role !== "tenant" && (
        <Link
          href="/checkout"
          data-tour="cart"
          aria-label={itemCount > 0 ? `Keranjang, ${itemCount} item` : "Keranjang"}
          className={clsx(
            "flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold transition-colors",
            itemCount > 0
              ? "bg-brand-500 text-white shadow-md shadow-brand-500/30 hover:bg-brand-600"
              : "border border-line text-ink hover:border-brand-500 hover:text-brand-600",
          )}
        >
          <ShoppingBag className="size-5" />
          <span className="hidden sm:inline">Keranjang</span>
          {itemCount > 0 && (
            // keyed by the count so it pops again on every add
            <span
              key={itemCount}
              className="grid min-w-5 animate-cart-bump place-items-center rounded-full bg-white px-1 text-xs font-bold text-brand-700"
            >
              {itemCount}
            </span>
          )}
        </Link>
      )}

      {/* replays the walkthrough: the dashboard's for tenants, the home page's for everyone else */}
      <button
        type="button"
        onClick={role === "tenant" ? () => router.push("/dashboard?tour=1") : startBuyerTour}
        aria-label="Panduan"
        data-tour="info"
        className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-brand-50"
      >
        <Info className="size-5" />
      </button>

      {user ? (
        <UserMenu name={user.name} email={user.email} role={user.role} />
      ) : (
        <div className="flex items-center gap-2 sm:gap-3">
          <Link href="/login" className="text-sm whitespace-nowrap hover:text-brand-600">
            Masuk
          </Link>
          <Link
            href="/signup"
            className="hidden rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-white hover:bg-brand-600 sm:inline-block"
          >
            Daftar
          </Link>
        </div>
      )}

      {/* tenants have their own dashboard tour */}
      {role !== "tenant" && <BuyerTour signedIn={Boolean(user)} />}
    </>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { ShoppingBag } from "lucide-react";
import { Logo } from "./logo";
import { useCart } from "./cart-provider";

const LINKS = [
  { href: "/", label: "Food" },
  { href: "/catering", label: "Catering" },
  { href: "/info", label: "Info" },
  { href: "/dashboard", label: "Tenant" },
];

export function Navbar() {
  const pathname = usePathname();
  const { itemCount } = useCart();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-4 sm:gap-4">
        <Logo />
        <nav className="flex flex-1 items-center gap-0.5 overflow-x-auto text-sm [scrollbar-width:none] sm:ml-6 sm:gap-4">
          {LINKS.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/" || pathname.startsWith("/tenants")
                : pathname.startsWith(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={clsx(
                  "rounded-full px-2.5 py-1.5 whitespace-nowrap transition-colors sm:px-3",
                  active ? "bg-brand-50 font-semibold text-brand-600" : "hover:text-brand-600",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>
        <Link
          href="/checkout"
          aria-label="Cart"
          className="relative grid size-9 place-items-center rounded-full hover:bg-brand-50"
        >
          <ShoppingBag className="size-5" />
          {itemCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-brand-500 text-[10px] font-bold text-white">
              {itemCount}
            </span>
          )}
        </Link>
        <Link href="/login" className="hidden text-sm hover:text-brand-600 sm:block">
          Login
        </Link>
        <Link
          href="/signup"
          className="hidden rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 sm:block"
        >
          Sign Up
        </Link>
      </div>
    </header>
  );
}

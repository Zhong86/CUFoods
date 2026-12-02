"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { formatPrice } from "@/lib/format";
import { useCart } from "./cart-provider";

// Everywhere a student moves around, except checkout itself and the account/auth pages.
const HIDDEN_ON = /^\/(checkout|login|signup|forgot-password|account|auth|dashboard|admin)(\/|$)/;

/** Sticky "N item · Rp X · Lihat keranjang" bar, like food apps show while you browse. */
export function CartBar() {
  const pathname = usePathname();
  const cart = useCart();
  if (!cart.ready || cart.itemCount === 0 || !cart.tenant || HIDDEN_ON.test(pathname)) return null;

  return (
    <>
      {/* keeps the end of the page from hiding behind the bar */}
      <div aria-hidden className="h-20" />
      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4">
        <Link
          href="/checkout"
          className="mx-auto flex max-w-xl items-center gap-3 rounded-2xl bg-brand-500 px-4 py-3 text-white shadow-lg shadow-brand-500/30 transition hover:bg-brand-600"
        >
          <span className="relative grid size-9 shrink-0 place-items-center rounded-full bg-white/20">
            <ShoppingBag className="size-5" />
            <span
              key={cart.itemCount}
              className="absolute -top-1 -right-1 grid size-5 animate-cart-bump place-items-center rounded-full bg-white text-[11px] font-bold text-brand-700"
            >
              {cart.itemCount}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">Lihat keranjang</span>
            <span className="block truncate text-xs text-white/85">{cart.tenant.name}</span>
          </span>
          <span className="font-bold tabular-nums">{formatPrice(cart.subtotal)}</span>
        </Link>
      </div>
    </>
  );
}

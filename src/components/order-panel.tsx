"use client";

import Link from "next/link";
import clsx from "clsx";
import { Minus, Plus } from "lucide-react";
import type { Tenant } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { isPoItem } from "@/lib/pre-order";
import { useCart } from "./cart-provider";

/**
 * Cart summary beside the menu on wide screens (phones use the sticky cart bar).
 * Order type and time are chosen at checkout.
 */
export function OrderPanel({ tenant }: { tenant: Tenant }) {
  const cart = useCart();
  const isThisTenant = cart.tenant?.id === tenant.id;
  const lines = isThisTenant ? cart.lines : [];

  return (
    <section className="card p-4">
      <h2 className="text-lg font-semibold">Keranjang</h2>
      {lines.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          {cart.tenant && cart.lines.length > 0 && !isThisTenant
            ? `Keranjangmu berisi menu dari ${cart.tenant.name}.`
            : "Belum ada menu. Tekan Tambah pada menu yang kamu mau."}
        </p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {lines.map((line) => (
            <li key={line.item.id} className="flex items-center gap-2">
              <span className="flex-1 truncate">{line.item.name}</span>
              <QtyButton
                label="Kurangi satu"
                onClick={() => cart.setQuantity(line.item.id, line.quantity - 1)}
              >
                <Minus className="size-3" />
              </QtyButton>
              <span className="w-4 text-center tabular-nums">{line.quantity}</span>
              <QtyButton
                label="Tambah satu"
                onClick={() => cart.setQuantity(line.item.id, line.quantity + 1)}
              >
                <Plus className="size-3" />
              </QtyButton>
              <span className="w-24 text-right tabular-nums">
                {formatPrice(line.item.price * line.quantity)}
              </span>
            </li>
          ))}
        </ul>
      )}

      {lines.length > 0 && (
        <div className="mt-3 flex justify-between border-t border-line pt-3 text-sm font-semibold">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatPrice(cart.subtotal)}</span>
        </div>
      )}

      <Link
        href={lines.length > 0 ? "/checkout" : "#"}
        aria-disabled={lines.length === 0}
        className={clsx(
          "mt-4 flex items-center justify-between rounded-xl px-4 py-3 font-semibold text-white",
          lines.length > 0 ? "bg-brand-500 hover:bg-brand-600" : "pointer-events-none bg-brand-300",
        )}
      >
        <span>{lines.length > 0 ? "Lanjut ke Checkout" : "Tambahkan menu dulu"}</span>
        {lines.length > 0 && <span>{formatPrice(cart.subtotal)}</span>}
      </Link>
      {lines.length > 0 && (
        <p className="mt-2 text-center text-xs text-muted">
          {isPoItem(lines[0].item)
            ? "Pre-order: pilih ambil/antar dan bayar di halaman checkout."
            : "Pilih ambil/antar dan jam di halaman checkout."}
        </p>
      )}
    </section>
  );
}

function QtyButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-6 place-items-center rounded-full border border-line hover:border-brand-500"
    >
      {children}
    </button>
  );
}

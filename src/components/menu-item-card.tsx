"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { MenuItem, Tenant } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { ConfirmDialog } from "./confirm-dialog";
import { FoodImage } from "./food-image";
import { useCart } from "./cart-provider";

export function MenuItemCard({ tenant, item }: { tenant: Tenant; item: MenuItem }) {
  const cart = useCart();
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const quantity =
    cart.tenant?.id === tenant.id
      ? (cart.lines.find((l) => l.item.id === item.id)?.quantity ?? 0)
      : 0;
  // the cart holds one shop: adding from another shop would empty it, so ask first
  const otherShop = cart.tenant && cart.tenant.id !== tenant.id && cart.lines.length > 0 ? cart.tenant : null;

  function add() {
    if (otherShop) setConfirmSwitch(true);
    else cart.add(tenant, item);
  }

  return (
    <article className="card flex gap-3 p-3 sm:flex-col sm:gap-0 sm:p-0 sm:overflow-hidden">
      <FoodImage
        src={item.image_url}
        name={item.name}
        className="size-24 shrink-0 rounded-xl sm:aspect-[4/3] sm:size-auto sm:w-full sm:rounded-none"
      />
      <div className="flex min-w-0 flex-1 flex-col sm:p-3">
        <h3 className="font-semibold">{item.name}</h3>
        <p className="line-clamp-2 text-xs text-muted">{item.description}</p>
        <div className="mt-auto flex items-end justify-between pt-2">
          <span className="font-semibold text-brand-600">{formatPrice(item.price)}</span>
          {quantity > 0 ? (
            <div className="flex items-center gap-2" aria-label={`${quantity} di keranjang`}>
              <StepButton label="Kurangi" onClick={() => cart.setQuantity(item.id, quantity - 1)}>
                <Minus className="size-3.5" />
              </StepButton>
              <span className="w-4 text-center text-sm font-semibold tabular-nums">{quantity}</span>
              <StepButton label="Tambah" onClick={() => cart.setQuantity(item.id, quantity + 1)} filled>
                <Plus className="size-3.5" />
              </StepButton>
            </div>
          ) : (
            <button
              type="button"
              disabled={!item.is_available}
              onClick={add}
              className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:bg-zinc-300"
            >
              {item.is_available ? "Tambah" : "Habis"}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSwitch}
        title="Ganti keranjang?"
        body={
          <>
            Keranjangmu masih berisi {cart.itemCount} menu dari <b>{otherShop?.name}</b>. Satu
            pesanan hanya bisa dari satu toko, jadi keranjang itu akan dikosongkan.
          </>
        }
        confirmLabel="Ya, ganti"
        cancelLabel="Simpan keranjang"
        onCancel={() => setConfirmSwitch(false)}
        onConfirm={() => {
          setConfirmSwitch(false);
          cart.add(tenant, item);
        }}
      />
    </article>
  );
}

function StepButton({
  label,
  onClick,
  filled,
  children,
}: {
  label: string;
  onClick: () => void;
  filled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={
        filled
          ? "grid size-7 place-items-center rounded-full bg-brand-500 text-white hover:bg-brand-600"
          : "grid size-7 place-items-center rounded-full border border-brand-300 text-brand-600 hover:border-brand-500"
      }
    >
      {children}
    </button>
  );
}

"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { MenuItem, Tenant } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { isPoItem, orderKind, poPhase } from "@/lib/pre-order";
import { useNowMinutes } from "@/lib/use-now";
import { ConfirmDialog } from "./confirm-dialog";
import { FoodImage } from "./food-image";
import { useCart } from "./cart-provider";
import { PoItemInfo } from "./pre-order-info";

export function MenuItemCard({
  tenant,
  item,
  left = null,
}: {
  tenant: Tenant;
  item: MenuItem;
  /** PO only: portions left, null without a limit or while loading */
  left?: number | null;
}) {
  const cart = useCart();
  const now = useNowMinutes();
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  const quantity =
    cart.tenant?.id === tenant.id
      ? (cart.lines.find((l) => l.item.id === item.id)?.quantity ?? 0)
      : 0;
  // the cart holds one shop: adding from another shop would empty it, so ask first
  const otherShop = cart.tenant && cart.tenant.id !== tenant.id && cart.lines.length > 0 ? cart.tenant : null;
  // ...and one kind of order: pre-orders (per pickup date) and regular menu go separately
  const otherKind =
    !otherShop && cart.lines.length > 0 && orderKind(cart.lines[0].item) !== orderKind(item);
  const po = isPoItem(item);
  // a PO item can be added only while its window is open (decided in the browser)
  const blocked = po
    ? now === null
      ? "Tambah"
      : poPhase(item) === "upcoming"
        ? "Belum dibuka"
        : poPhase(item) === "closed"
          ? "Ditutup"
          : left === 0
            ? "Habis"
            : null
    : null;

  function add() {
    if (otherShop || otherKind) setConfirmSwitch(true);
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
        {po && <PoItemInfo shop={tenant} item={item} left={left} />}
        <div className="mt-auto flex items-end justify-between pt-2">
          <span className="font-semibold text-brand-600">{formatPrice(item.price)}</span>
          {quantity > 0 ? (
            <div className="flex items-center gap-2" aria-label={`${quantity} di keranjang`}>
              <StepButton label="Kurangi" onClick={() => cart.setQuantity(item.id, quantity - 1)}>
                <Minus className="size-3.5" />
              </StepButton>
              <span className="w-4 text-center text-sm font-semibold tabular-nums">{quantity}</span>
              <StepButton
                label="Tambah"
                disabled={left !== null && quantity >= left}
                onClick={() => cart.setQuantity(item.id, quantity + 1)}
                filled
              >
                <Plus className="size-3.5" />
              </StepButton>
            </div>
          ) : (
            <button
              type="button"
              disabled={!item.is_available || blocked !== null}
              onClick={add}
              className="rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-600 disabled:bg-zinc-300"
            >
              {!item.is_available ? "Habis" : (blocked ?? "Tambah")}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSwitch}
        title="Ganti keranjang?"
        body={
          otherShop ? (
            <>
              Keranjangmu masih berisi {cart.itemCount} menu dari <b>{otherShop.name}</b>. Satu
              pesanan hanya bisa dari satu toko, jadi keranjang itu akan dikosongkan.
            </>
          ) : (
            <>
              Keranjangmu masih berisi {cart.itemCount} menu lain.{" "}
              {po && cart.lines[0] && isPoItem(cart.lines[0].item)
                ? "Pre-order dengan tanggal ambil berbeda dipesan terpisah"
                : "Menu pre-order dan menu tetap dipesan terpisah"}
              , jadi keranjang itu akan dikosongkan.
            </>
          )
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
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  filled?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={
        filled
          ? "grid size-7 place-items-center rounded-full bg-brand-500 text-white hover:bg-brand-600 disabled:bg-zinc-300"
          : "grid size-7 place-items-center rounded-full border border-brand-300 text-brand-600 hover:border-brand-500"
      }
    >
      {children}
    </button>
  );
}

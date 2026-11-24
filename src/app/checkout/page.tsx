"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { useCart } from "@/components/cart-provider";
import { FULFILLMENT_OPTIONS, formatSlot } from "@/lib/scheduling";
import { formatPrice } from "@/lib/format";

export default function CheckoutPage() {
  const cart = useCart();
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [placed, setPlaced] = useState<{ slot: string; tenant: string } | null>(null);

  if (placed) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <CheckCircle2 className="mx-auto size-12 text-green-600" />
        <h1 className="mt-3 text-xl font-bold">Order placed!</h1>
        <p className="mt-1 text-muted">
          {placed.tenant} will have it ready at <b>{placed.slot} WIB</b>.
        </p>
        <Link href="/" className="mt-6 inline-block text-brand-600 hover:underline">
          Back to Food
        </Link>
      </div>
    );
  }

  if (!cart.tenant || cart.lines.length === 0) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <p className="text-muted">Your cart is empty.</p>
        <Link href="/" className="mt-4 inline-block text-brand-600 hover:underline">
          Browse tenants
        </Link>
      </div>
    );
  }

  const needsAddress = cart.fulfillment === "delivery";
  const canPlace =
    cart.fulfillment !== null && cart.slotMinutes !== null && (!needsAddress || address.trim());

  function placeOrder() {
    // TODO: call supabase.rpc("place_order", {...}) — it re-checks the slot quota atomically.
    setPlaced({ slot: formatSlot(cart.slotMinutes!), tenant: cart.tenant!.name });
    cart.clear();
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-bold">Checkout</h1>

      <section className="card space-y-2 p-4 text-sm">
        <Row label="Tenant" value={cart.tenant.name} />
        <Row
          label="Order option"
          value={FULFILLMENT_OPTIONS.find((o) => o.value === cart.fulfillment)?.label ?? "—"}
        />
        <Row
          label="Arrives at"
          value={cart.slotMinutes !== null ? `${formatSlot(cart.slotMinutes)} WIB today` : "—"}
        />
        <Link
          href={`/tenants/${cart.tenant.slug}`}
          className="inline-block text-brand-600 hover:underline"
        >
          Change
        </Link>
      </section>

      <section className="card p-4">
        <ul className="space-y-1 text-sm">
          {cart.lines.map((l) => (
            <li key={l.item.id} className="flex justify-between">
              <span>
                {l.item.name} × {l.quantity}
              </span>
              <span className="tabular-nums">{formatPrice(l.item.price * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          <Row label="Subtotal" value={formatPrice(cart.subtotal)} />
          {cart.deliveryFee > 0 && <Row label="Delivery" value={formatPrice(cart.deliveryFee)} />}
          <Row label="Total" value={formatPrice(cart.total)} bold />
        </div>
      </section>

      <section className="card space-y-3 p-4">
        {needsAddress && (
          <label className="block text-sm">
            <span className="font-medium">Delivery location</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Building B, Room 302"
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            />
          </label>
        )}
        <label className="block text-sm">
          <span className="font-medium">Notes for the tenant</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="No chilli, extra sauce…"
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          />
        </label>
      </section>

      <button
        type="button"
        disabled={!canPlace}
        onClick={placeOrder}
        className="flex w-full items-center justify-between rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
      >
        <span>Place Order</span>
        <span>{formatPrice(cart.total)}</span>
      </button>
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-semibold" : ""}`}>
      <span className="text-muted">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

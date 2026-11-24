"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart-provider";
import { placeOrder } from "@/app/checkout/actions";
import { FULFILLMENT_OPTIONS, formatSlot } from "@/lib/scheduling";
import { formatPrice } from "@/lib/format";
import { useNowMinutes } from "@/lib/use-now";

export function CheckoutForm({ loggedIn, hasPhone }: { loggedIn: boolean; hasPhone: boolean }) {
  const cart = useCart();
  const router = useRouter();
  const now = useNowMinutes();
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!cart.ready) return <div className="card mx-auto h-80 max-w-xl animate-pulse" />;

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

  const tenant = cart.tenant;
  const slotPassed =
    cart.slotMinutes !== null &&
    now !== null &&
    cart.slotMinutes < now + tenant.lead_time_minutes;
  const needsAddress = cart.fulfillment === "delivery";
  const canPlace =
    loggedIn &&
    cart.fulfillment !== null &&
    cart.slotMinutes !== null &&
    !slotPassed &&
    (!needsAddress || address.trim() !== "");

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await placeOrder({
        tenantId: tenant.id,
        fulfillment: cart.fulfillment!,
        slotMinutes: cart.slotMinutes!,
        items: cart.lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        deliveryAddress: address,
        notes,
      });
      if (result.error || !result.orderId) {
        setError(result.error ?? "Something went wrong. Please try again.");
        return;
      }
      cart.clear();
      router.push(`/orders?placed=${result.orderId}`);
    });
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-display text-3xl">Checkout</h1>

      <section className="card space-y-2 p-4 text-sm">
        <Row label="Tenant" value={tenant.name} />
        <Row
          label="Order option"
          value={FULFILLMENT_OPTIONS.find((o) => o.value === cart.fulfillment)?.label ?? "—"}
        />
        <Row
          label="Arrives at"
          value={cart.slotMinutes !== null ? `${formatSlot(cart.slotMinutes)} WIB today` : "—"}
        />
        {slotPassed && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-900">
            That time has passed. Pick a later slot.
          </p>
        )}
        <Link href={`/tenants/${tenant.slug}`} className="inline-block text-brand-600 hover:underline">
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
        <p className="mt-2 text-xs text-muted">Pay the tenant when you receive your food.</p>
      </section>

      <section className="card space-y-3 p-4">
        {needsAddress && (
          <label className="block text-sm">
            <span className="font-medium">Delivery location</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={200}
              placeholder="e.g. Building B, Room 302"
              className="input mt-1"
            />
          </label>
        )}
        <label className="block text-sm">
          <span className="font-medium">Notes for the tenant</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="No chilli, extra sauce…"
            className="input mt-1"
          />
        </label>
        {loggedIn && !hasPhone && (
          <p className="text-xs text-muted">
            Tip:{" "}
            <Link href="/account" className="text-brand-600 hover:underline">
              add your WhatsApp number
            </Link>{" "}
            so the tenant can reach you.
          </p>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}{" "}
          <Link href={`/tenants/${tenant.slug}`} className="font-medium underline">
            Back to {tenant.name}
          </Link>
        </p>
      )}

      {loggedIn ? (
        <button
          type="button"
          disabled={!canPlace || pending}
          onClick={submit}
          className="flex w-full items-center justify-between rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          <span>{pending ? "Placing order…" : "Place Order"}</span>
          <span>{formatPrice(cart.total)}</span>
        </button>
      ) : (
        <Link
          href="/login?next=/checkout"
          className="flex w-full items-center justify-center rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600"
        >
          Log in to place your order
        </Link>
      )}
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

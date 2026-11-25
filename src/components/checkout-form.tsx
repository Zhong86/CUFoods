"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Banknote, Minus, Plus, QrCode } from "lucide-react";
import type { PaymentMethod } from "@/lib/types";
import { useCart } from "@/components/cart-provider";
import { OrderOptions, effectiveFulfillment } from "@/components/order-options";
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
  const [chosenPayment, setPayment] = useState<PaymentMethod | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (!cart.ready) return <div className="card mx-auto h-80 max-w-xl animate-pulse" />;

  if (!cart.tenant || cart.lines.length === 0) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <p className="text-muted">Keranjangmu kosong.</p>
        <Link href="/" className="mt-4 inline-block text-brand-600 hover:underline">
          Lihat tenant
        </Link>
      </div>
    );
  }

  const tenant = cart.tenant;
  const slotPassed =
    cart.slotMinutes !== null &&
    now !== null &&
    cart.slotMinutes < now + tenant.lead_time_minutes;
  const acceptsQris = Boolean(tenant.qris_image_url);
  // QRIS by default when the shop has it
  const payment: PaymentMethod = acceptsQris ? (chosenPayment ?? "qris") : "cash";
  // a shop with a single order type doesn't make the student pick it
  const fulfillment = effectiveFulfillment(tenant, cart.fulfillment);
  const needsAddress = fulfillment === "delivery";
  const deliveryFee = needsAddress ? tenant.delivery_fee : 0;
  const total = cart.subtotal + deliveryFee;
  // what still blocks the order, shown on the button instead of just greying it out
  const missing = !fulfillment
    ? "Pilih ambil/antar dulu"
    : cart.slotMinutes === null || slotPassed
      ? "Pilih jam dulu"
      : needsAddress && address.trim() === ""
        ? "Isi lokasi pengantaran"
        : null;

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await placeOrder({
        tenantId: tenant.id,
        fulfillment: fulfillment!,
        slotMinutes: cart.slotMinutes!,
        items: cart.lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        deliveryAddress: address,
        notes,
        paymentMethod: payment,
      });
      if (result.error || !result.orderId) {
        setError(result.error ?? "Terjadi kesalahan. Silakan coba lagi.");
        return;
      }
      cart.clear();
      // QRIS orders open the payment popup straight away
      router.push(`/orders?placed=${result.orderId}${payment === "qris" ? "&pay=1" : ""}`);
    });
  }

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="font-display text-3xl">Konfirmasi pesanan</h1>

      <section className="card space-y-3 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-semibold">{tenant.name}</h2>
          <Link href={`/tenants/${tenant.slug}`} className="text-sm text-brand-600 hover:underline">
            Tambah menu
          </Link>
        </div>
        <OrderOptions tenant={tenant} />
        {slotPassed && (
          <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            Jam {formatSlot(cart.slotMinutes!)} sudah lewat. Pilih slot berikutnya.
          </p>
        )}
        {fulfillment && cart.slotMinutes !== null && !slotPassed && (
          <p className="rounded-lg bg-green-50 p-2 text-sm text-green-800">
            {FULFILLMENT_OPTIONS.find((o) => o.value === fulfillment)?.label} · siap tepat pukul{" "}
            <b>{formatSlot(cart.slotMinutes)} WIB</b> hari ini
          </p>
        )}
      </section>

      <section className="card p-4">
        <ul className="space-y-1 text-sm">
          {cart.lines.map((l) => (
            <li key={l.item.id} className="flex items-center gap-2 py-0.5">
              <span className="min-w-0 flex-1 truncate">{l.item.name}</span>
              <button
                type="button"
                aria-label="Kurangi satu"
                onClick={() => cart.setQuantity(l.item.id, l.quantity - 1)}
                className="grid size-6 place-items-center rounded-full border border-line hover:border-brand-500"
              >
                <Minus className="size-3" />
              </button>
              <span className="w-4 text-center tabular-nums">{l.quantity}</span>
              <button
                type="button"
                aria-label="Tambah satu"
                onClick={() => cart.setQuantity(l.item.id, l.quantity + 1)}
                className="grid size-6 place-items-center rounded-full border border-line hover:border-brand-500"
              >
                <Plus className="size-3" />
              </button>
              <span className="w-24 text-right tabular-nums">{formatPrice(l.item.price * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          <Row label="Subtotal" value={formatPrice(cart.subtotal)} />
          {deliveryFee > 0 && <Row label="Ongkos antar" value={formatPrice(deliveryFee)} />}
          <Row label="Total" value={formatPrice(total)} bold />
        </div>
      </section>

      <section className="card space-y-2 p-4">
        <h2 className="text-sm font-semibold">Pembayaran</h2>
        <PaymentOption
          checked={payment === "qris"}
          disabled={!acceptsQris}
          onSelect={() => setPayment("qris")}
          Icon={QrCode}
          title="QRIS"
          body={
            acceptsQris
              ? "Scan QR toko setelah memesan, lalu simpan bukti bayarmu."
              : "Toko ini belum menyediakan QRIS."
          }
        />
        <PaymentOption
          checked={payment === "cash"}
          onSelect={() => setPayment("cash")}
          Icon={Banknote}
          title="Tunai"
          body="Bayar langsung ke tenant saat menerima makanan."
        />
      </section>

      <section className="card space-y-3 p-4">
        {needsAddress && (
          <label className="block text-sm">
            <span className="font-medium">Lokasi pengantaran</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              maxLength={200}
              placeholder="contoh: Gedung B, Ruang 302"
              className="input mt-1"
            />
          </label>
        )}
        <label className="block text-sm">
          <span className="font-medium">Catatan untuk tenant</span>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="Tanpa cabai, saus ekstra…"
            className="input mt-1"
          />
        </label>
        {loggedIn && !hasPhone && (
          <p className="text-xs text-muted">
            Tips:{" "}
            <Link href="/account" className="text-brand-600 hover:underline">
              tambahkan nomor WhatsApp-mu
            </Link>{" "}
            agar tenant bisa menghubungimu.
          </p>
        )}
      </section>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}{" "}
          <Link href={`/tenants/${tenant.slug}`} className="font-medium underline">
            Kembali ke {tenant.name}
          </Link>
        </p>
      )}

      {loggedIn ? (
        <button
          type="button"
          disabled={missing !== null || pending}
          onClick={submit}
          className="flex w-full items-center justify-between rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          <span>{pending ? "Memesan…" : (missing ?? "Pesan Sekarang")}</span>
          <span>{formatPrice(total)}</span>
        </button>
      ) : (
        <Link
          href="/login?next=/checkout"
          className="flex w-full items-center justify-center rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600"
        >
          Masuk untuk memesan
        </Link>
      )}
    </div>
  );
}

function PaymentOption({
  checked,
  disabled,
  onSelect,
  Icon,
  title,
  body,
}: {
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  Icon: typeof QrCode;
  title: string;
  body: string;
}) {
  return (
    <label
      className={clsx(
        "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm",
        checked ? "border-brand-500 bg-brand-50" : "border-line",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input
        type="radio"
        name="payment"
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="mt-1 accent-brand-500"
      />
      <Icon className="mt-0.5 size-4 shrink-0 text-brand-600" />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="text-xs text-muted">{body}</span>
      </span>
    </label>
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

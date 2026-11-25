"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Banknote, QrCode } from "lucide-react";
import type { PaymentMethod } from "@/lib/types";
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

      <section className="card space-y-2 p-4 text-sm">
        <Row label="Tenant" value={tenant.name} />
        <Row
          label="Pilihan pesanan"
          value={FULFILLMENT_OPTIONS.find((o) => o.value === cart.fulfillment)?.label ?? "—"}
        />
        <Row
          label="Siap pukul"
          value={cart.slotMinutes !== null ? `${formatSlot(cart.slotMinutes)} WIB hari ini` : "—"}
        />
        {slotPassed && (
          <p className="rounded-lg bg-amber-50 p-2 text-amber-900">
            Jam itu sudah lewat. Pilih slot berikutnya.
          </p>
        )}
        <Link href={`/tenants/${tenant.slug}`} className="inline-block text-brand-600 hover:underline">
          Ubah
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
          {cart.deliveryFee > 0 && <Row label="Ongkos antar" value={formatPrice(cart.deliveryFee)} />}
          <Row label="Total" value={formatPrice(cart.total)} bold />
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
          disabled={!canPlace || pending}
          onClick={submit}
          className="flex w-full items-center justify-between rounded-xl bg-brand-500 px-4 py-3 font-semibold text-white hover:bg-brand-600 disabled:bg-brand-300"
        >
          <span>{pending ? "Memesan…" : "Pesan Sekarang"}</span>
          <span>{formatPrice(cart.total)}</span>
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

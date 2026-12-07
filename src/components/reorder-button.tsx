"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import type { MenuItem } from "@/lib/types";
import { createClient } from "@/lib/supabase/client";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { fetchShop, useCart, type CartLine } from "@/components/cart-provider";
import { orderKind } from "@/lib/pre-order";

/**
 * "Pesan lagi": put a past order's items back in the cart at today's prices and go to
 * checkout. Items the shop no longer sells are left out.
 */
export function ReorderButton({
  tenantId,
  items,
}: {
  tenantId: string;
  items: { menuItemId: string; quantity: number }[];
}) {
  const cart = useCart();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reorder() {
    setAsking(false);
    setError(null);
    startTransition(async () => {
      const [tenant, { data: menu }] = await Promise.all([
        fetchShop(tenantId),
        createClient()
          .from("menu_items")
          .select("*")
          .eq("tenant_id", tenantId)
          .eq("is_available", true)
          .in(
            "id",
            items.map((i) => i.menuItemId),
          )
          .returns<MenuItem[]>(),
      ]);
      if (!tenant || !tenant.is_active) {
        setError("Toko ini sedang tidak menerima pesanan.");
        return;
      }
      const lines: CartLine[] = items.flatMap((i) => {
        const item = menu?.find((m) => m.id === i.menuItemId);
        return item ? [{ item, quantity: i.quantity }] : [];
      });
      if (lines.length === 0) {
        setError("Menu dari pesanan ini sudah tidak tersedia.");
        return;
      }
      // a menu may have become (or stopped being) a pre-order since: one kind per order
      cart.fill(
        tenant,
        lines.filter((l) => orderKind(l.item) === orderKind(lines[0].item)),
      );
      router.push("/checkout");
    });
  }

  // don't silently throw away what's already in the cart
  const replacesCart = cart.itemCount > 0;

  return (
    <div className="text-right">
      <button
        type="button"
        disabled={pending}
        onClick={() => (replacesCart ? setAsking(true) : reorder())}
        className="inline-flex items-center gap-1.5 rounded-lg border border-brand-500 px-3 py-1.5 text-sm font-semibold text-brand-600 hover:bg-brand-50 disabled:opacity-50"
      >
        <RotateCcw className="size-3.5" />
        {pending ? "Memuat…" : "Pesan lagi"}
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <ConfirmDialog
        open={asking}
        title="Ganti isi keranjang?"
        body={`Keranjangmu${cart.tenant ? ` dari ${cart.tenant.name}` : ""} akan diganti dengan menu dari pesanan ini.`}
        confirmLabel="Ganti"
        onConfirm={reorder}
        onCancel={() => setAsking(false)}
      />
    </div>
  );
}

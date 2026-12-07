"use server";

import { revalidatePath } from "next/cache";
import type { Fulfillment, PaymentMethod } from "@/lib/types";
import { getCurrentUser } from "@/lib/auth";
import { slotToIso } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";

export interface PlaceOrderInput {
  tenantId: string;
  fulfillment: Fulfillment;
  /** null for a pre-order: the items' pickup date sets the time */
  slotMinutes: number | null;
  items: { menuItemId: string; quantity: number }[];
  deliveryAddress: string;
  notes: string;
  paymentMethod: PaymentMethod;
}

const FULFILLMENTS: Fulfillment[] = ["dine_in", "pickup", "delivery"];

// place_order raises these in English; show them in Indonesian.
const FRIENDLIER: Record<string, string> = {
  "This slot is full": "Slot itu baru saja penuh. Silakan pilih jam lain.",
  "This slot is no longer available": "Jam itu sudah lewat. Silakan pilih slot berikutnya.",
  "A menu item is no longer available": "Ada menu yang sudah tidak tersedia. Periksa keranjangmu.",
  "Tenant not found": "Toko ini sedang tidak menerima pesanan.",
  "Delivery address is required": "Isi lokasi pengantaran.",
  "Orders can only be scheduled for today": "Pesanan hanya bisa untuk hari ini.",
  "Invalid time slot": "Jam yang dipilih tidak valid. Silakan pilih ulang.",
  "Order is empty": "Keranjangmu kosong.",
  "Invalid quantity": "Jumlah pesanan tidak valid.",
  "This tenant does not accept QRIS": "Toko ini belum menerima QRIS. Pilih bayar tunai.",
  "This tenant does not accept bank transfer": "Toko ini belum menerima transfer. Pilih cara bayar lain.",
  "This tenant does not accept cash": "Toko ini tidak menerima tunai. Pilih QRIS atau transfer.",
  "This tenant is closed today": "Toko ini libur hari ini.",
  "This pre-order is closed": "Pre-order ini sudah ditutup.",
  "This pre-order is not open yet": "Pre-order ini belum dibuka.",
  "Pre-orders must be paid online": "Pre-order dibayar online. Pilih QRIS atau transfer.",
  "Pre-order and regular items must be ordered separately":
    "Menu pre-order dan menu tetap dipesan terpisah. Periksa keranjangmu.",
  "Pre-order items must share a pickup date":
    "Menu pre-order dengan tanggal ambil berbeda dipesan terpisah.",
  "Too many orders, try again later": "Kamu terlalu sering memesan. Tunggu beberapa menit lalu coba lagi.",
  "Too many pending orders":
    "Kamu masih punya 5 pesanan yang menunggu tenant. Tunggu sampai diterima sebelum memesan lagi.",
};

function translate(message: string) {
  // "Not enough stock:<left>:<name>", "Sold out:<name>"
  if (message.startsWith("Not enough stock:")) {
    const [, left, ...name] = message.split(":");
    return `Stok ${name.join(":")} tinggal ${left} porsi. Kurangi jumlah pesananmu.`;
  }
  if (message.startsWith("Sold out:")) {
    return `Stok ${message.slice("Sold out:".length)} sudah habis.`;
  }
  if (message.startsWith("This tenant does not offer")) {
    return "Toko ini tidak menyediakan pilihan pesanan tersebut.";
  }
  return FRIENDLIER[message] ?? "Pesanan gagal dibuat. Silakan coba lagi.";
}

export async function placeOrder(
  input: PlaceOrderInput,
): Promise<{ orderId?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Silakan masuk untuk memesan." };

  // The client is untrusted: re-check the shape here; the database checks the rest.
  const validItems =
    Array.isArray(input.items) &&
    input.items.length > 0 &&
    input.items.length <= 50 &&
    input.items.every(
      (i) => typeof i.menuItemId === "string" && Number.isInteger(i.quantity) && i.quantity >= 1 && i.quantity <= 50,
    );
  if (
    !validItems ||
    !FULFILLMENTS.includes(input.fulfillment) ||
    !["cash", "qris", "transfer"].includes(input.paymentMethod) ||
    (input.slotMinutes !== null &&
      (!Number.isInteger(input.slotMinutes) ||
        input.slotMinutes < 0 ||
        input.slotMinutes >= 24 * 60))
  ) {
    return { error: "Ada yang salah dengan pesananmu. Periksa lalu coba lagi." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_tenant_id: input.tenantId,
    p_fulfillment: input.fulfillment,
    // regular items need the slot; PO items ignore it
    p_slot_at: input.slotMinutes === null ? null : slotToIso(input.slotMinutes),
    p_items: input.items.map((i) => ({ menu_item_id: i.menuItemId, quantity: i.quantity })),
    p_delivery_address: input.deliveryAddress.trim().slice(0, 200) || null,
    p_notes: input.notes.trim().slice(0, 300) || null,
    p_payment_method: input.paymentMethod,
  });
  if (error) return { error: translate(error.message) };

  revalidatePath("/orders");
  return { orderId: data as string };
}

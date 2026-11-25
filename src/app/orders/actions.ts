"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function cancelMyOrder(orderId: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  const supabase = await createClient();
  // cancel_my_order checks ownership and that the order is still pending
  const { error } = await supabase.rpc("cancel_my_order", { p_order_id: orderId });
  if (error) {
    return {
      error: error.message.includes("no longer be cancelled")
        ? "Pesanan ini sudah tidak bisa dibatalkan."
        : "Gagal membatalkan pesanan. Coba lagi.",
    };
  }
  revalidatePath("/orders");
  return {};
}

/** The student says they paid by QRIS. Not verified: they keep the proof. */
export async function markOrderPaid(orderId: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_order_paid", { p_order_id: orderId });
  if (error) return { error: "Pesanan ini tidak bisa ditandai sudah bayar." };
  revalidatePath("/orders");
  return {};
}

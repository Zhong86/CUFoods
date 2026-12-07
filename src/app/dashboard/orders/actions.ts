"use server";

import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@/lib/types";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function setOrderStatus(
  orderId: string,
  status: OrderStatus,
): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (user?.role !== "tenant") return { error: "Hanya pemilik toko yang bisa mengubah pesanan." };

  const supabase = await createClient();
  // set_order_status checks the caller owns the shop and the step is allowed
  const { error } = await supabase.rpc("set_order_status", {
    p_order_id: orderId,
    p_status: status,
  });
  if (error) {
    return {
      error: error.message.startsWith("Can't change")
        ? "Status pesanan sudah berubah. Muat ulang halaman."
        : error.message.includes("not paid yet")
          ? "Pre-order ini belum dibayar. Terima setelah bukti bayar masuk."
          : "Gagal mengubah pesanan. Coba lagi.",
    };
  }
  revalidatePath("/dashboard");
  return {};
}

/** The tenant has sorted out a student's report (refund, re-delivery, …). */
export async function resolveIssue(orderId: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (user?.role !== "tenant") return { error: "Hanya pemilik toko yang bisa mengubah pesanan." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_order_issue", { p_order_id: orderId });
  if (error) return { error: "Laporan ini sudah ditandai selesai. Muat ulang halaman." };
  revalidatePath("/dashboard");
  return {};
}

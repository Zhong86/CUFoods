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

/** The student uploaded their payment proof (QRIS / transfer); the shop checks it. */
export async function submitPaymentProof(orderId: string, path: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_payment_proof", { p_order_id: orderId, p_path: path });
  if (error) return { error: "Bukti bayar tidak bisa disimpan untuk pesanan ini." };
  revalidatePath("/orders");
  return {};
}

/** The student got their food: finish the order themselves. */
export async function confirmReceived(orderId: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_order_received", { p_order_id: orderId });
  if (error) return { error: "Status pesanan sudah berubah. Muat ulang halaman." };
  revalidatePath("/orders");
  return {};
}

/** The tenant finished the order but the student says it went wrong (e.g. never arrived). */
export async function reportIssue(orderId: string, note: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  if (note.trim() === "") return { error: "Ceritakan apa yang terjadi." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_order_issue", {
    p_order_id: orderId,
    p_note: note.slice(0, 500),
  });
  if (error) {
    return {
      error: error.message.includes("window has closed")
        ? "Laporan hanya bisa dikirim sampai 24 jam setelah pesanan selesai."
        : error.message.includes("already reported")
          ? "Pesanan ini sudah kamu laporkan."
          : "Gagal mengirim laporan. Coba lagi.",
    };
  }
  revalidatePath("/orders");
  return {};
}

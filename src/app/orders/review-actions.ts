"use server";

import { revalidatePath, updateTag } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { CATALOG_TAG } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/server";

/** Rate a completed order (1–5 stars, optional comment). Re-submitting updates it. */
export async function submitReview(
  orderId: string,
  rating: number,
  comment: string,
): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "Pilih 1–5 bintang." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_review", {
    p_order_id: orderId,
    p_rating: rating,
    p_comment: comment.slice(0, 500),
  });
  if (error) {
    return {
      error: error.message.includes("completed")
        ? "Ulasan bisa diberikan setelah pesanan selesai."
        : "Gagal menyimpan ulasan. Coba lagi.",
    };
  }

  // the shop's rating changes for everyone
  updateTag(CATALOG_TAG);
  revalidatePath("/orders");
  return {};
}

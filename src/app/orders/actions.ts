"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function cancelMyOrder(orderId: string): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Please log in again." };
  const supabase = await createClient();
  // cancel_my_order checks ownership and that the order is still pending
  const { error } = await supabase.rpc("cancel_my_order", { p_order_id: orderId });
  if (error) return { error: error.message };
  revalidatePath("/orders");
  return {};
}

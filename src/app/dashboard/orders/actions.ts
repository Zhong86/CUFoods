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
  if (user?.role !== "tenant") return { error: "Only the shop owner can update orders." };

  const supabase = await createClient();
  // set_order_status checks the caller owns the shop and the step is allowed
  const { error } = await supabase.rpc("set_order_status", {
    p_order_id: orderId,
    p_status: status,
  });
  if (error) return { error: error.message };
  revalidatePath("/dashboard/orders");
  return {};
}

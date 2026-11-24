"use server";

import { revalidatePath } from "next/cache";
import type { Fulfillment } from "@/lib/types";
import { getCurrentUser } from "@/lib/auth";
import { slotToIso } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";

export interface PlaceOrderInput {
  tenantId: string;
  fulfillment: Fulfillment;
  slotMinutes: number;
  items: { menuItemId: string; quantity: number }[];
  deliveryAddress: string;
  notes: string;
}

const FULFILLMENTS: Fulfillment[] = ["dine_in", "pickup", "delivery"];

// place_order raises these; reword the ones students are likely to hit.
const FRIENDLIER: Record<string, string> = {
  "This slot is full": "That time slot just filled up. Please pick another time.",
  "This slot is no longer available": "That time has passed. Please pick a later slot.",
  "A menu item is no longer available":
    "One of your items is no longer available. Please review your cart.",
  "Tenant not found": "This shop isn't taking orders right now.",
};

export async function placeOrder(
  input: PlaceOrderInput,
): Promise<{ orderId?: string; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in to place your order." };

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
    !Number.isInteger(input.slotMinutes) ||
    input.slotMinutes < 0 ||
    input.slotMinutes >= 24 * 60
  ) {
    return { error: "Something is wrong with your order. Please review it and try again." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("place_order", {
    p_tenant_id: input.tenantId,
    p_fulfillment: input.fulfillment,
    p_slot_at: slotToIso(input.slotMinutes),
    p_items: input.items.map((i) => ({ menu_item_id: i.menuItemId, quantity: i.quantity })),
    p_delivery_address: input.deliveryAddress.trim().slice(0, 200) || null,
    p_notes: input.notes.trim().slice(0, 300) || null,
  });
  if (error) return { error: FRIENDLIER[error.message] ?? error.message };

  revalidatePath("/orders");
  return { orderId: data as string };
}

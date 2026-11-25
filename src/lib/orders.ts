// Server-side order reads (RLS limits each user to their own orders / their shop's orders).
import type { Order, OrderItem, Tenant } from "./types";
import { createClient } from "./supabase/server";
import { todayInJakarta } from "./scheduling";

export interface StudentOrder extends Order {
  order_items: OrderItem[];
  tenant: Pick<Tenant, "name" | "slug" | "qris_image_url"> | null;
}

export interface ShopOrder extends Order {
  order_items: OrderItem[];
  student: { full_name: string | null; phone: string | null } | null;
}

export async function getMyOrders(studentId: string): Promise<StudentOrder[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), tenant:tenants(name, slug, qris_image_url)")
    .eq("student_id", studentId)
    .order("created_at", { ascending: false })
    .limit(50)
    .returns<StudentOrder[]>();
  return data ?? [];
}

/** All of today's (WIB) orders for a shop, earliest slot first. */
export async function getShopOrdersToday(tenantId: string): Promise<ShopOrder[]> {
  const day = todayInJakarta();
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), student:profiles(full_name, phone)")
    .eq("tenant_id", tenantId)
    .gte("slot_at", `${day}T00:00:00+07:00`)
    .lte("slot_at", `${day}T23:59:59+07:00`)
    .order("slot_at")
    .order("created_at")
    .returns<ShopOrder[]>();
  return data ?? [];
}

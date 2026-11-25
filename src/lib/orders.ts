// Server-side order reads (RLS limits each user to their own orders / their shop's orders).
import type { Order, OrderItem, Tenant } from "./types";
import { createClient } from "./supabase/server";
import { todayInJakarta } from "./scheduling";

export interface StudentOrder extends Order {
  order_items: OrderItem[];
  tenant: Pick<
    Tenant,
    "name" | "slug" | "qris_image_url" | "location" | "address" | "latitude" | "longitude" | "contact_phone"
  > | null;
  /** the student's own review, once the order is completed and rated */
  review: { rating: number; comment: string | null } | null;
}

export interface ShopOrder extends Order {
  order_items: OrderItem[];
  student: { full_name: string | null; phone: string | null } | null;
}

/** Cancel pending orders nobody accepted in time; also runs every minute via pg_cron. */
async function expireUnaccepted(supabase: Awaited<ReturnType<typeof createClient>>) {
  await supabase.rpc("expire_unaccepted_orders");
}

export async function getMyOrders(studentId: string): Promise<StudentOrder[]> {
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const { data } = await supabase
    .from("orders")
    .select(
      "*, order_items(*), review:reviews(rating, comment), tenant:tenants(name, slug, qris_image_url, location, address, latitude, longitude, contact_phone)",
    )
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
  await expireUnaccepted(supabase);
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

/** A shop's orders whose slot falls between two WIB dates (inclusive), oldest first. */
export async function getShopOrdersBetween(
  tenantId: string,
  fromDate: string,
  toDate: string,
): Promise<ShopOrder[]> {
  const supabase = await createClient();
  await expireUnaccepted(supabase);
  const { data } = await supabase
    .from("orders")
    .select("*, order_items(*), student:profiles(full_name, phone)")
    .eq("tenant_id", tenantId)
    .gte("slot_at", `${fromDate}T00:00:00+07:00`)
    .lte("slot_at", `${toDate}T23:59:59+07:00`)
    .order("slot_at")
    .returns<ShopOrder[]>();
  return data ?? [];
}

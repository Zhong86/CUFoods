import { timingSafeEqual } from "node:crypto";
import {
  paymentRejectedMessage,
  studentMessage,
  tenantMessages,
  type OrderEvent,
  type OrderMessage,
} from "@/lib/order-messages";
import { pushConfigured, pushToUser } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";

interface OrderRow extends OrderEvent {
  order_no: number;
  student_id: string | null;
  tenant_id: string;
  slot_at: string;
  issue_reported_at: string | null;
}

interface Hook {
  type: "INSERT" | "UPDATE";
  record: OrderRow;
  old_record: OrderRow | null;
}

function secretMatches(given: string | null) {
  const expected = process.env.PUSH_WEBHOOK_SECRET;
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Called by the database (private.notify_order_change, via pg_net) whenever an order
 * is placed or changes in a way someone should hear about, even with the site closed.
 */
export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-push-secret"))) {
    return new Response("Forbidden", { status: 403 });
  }
  if (!pushConfigured) return Response.json({ skipped: "push not configured" });

  const { type, record: order, old_record: old } = (await request.json()) as Hook;
  const changed = (field: keyof OrderRow) => type === "UPDATE" && !old?.[field] && Boolean(order[field]);

  const supabase = createAdminClient()!;
  const { data: shop } = await supabase
    .from("tenants")
    .select("name, location, address, owner_id")
    .eq("id", order.tenant_id)
    .maybeSingle<{ name: string; location: string | null; address: string | null; owner_id: string }>();
  if (!shop) return Response.json({ sent: 0 });

  const toTenant: OrderMessage[] = [];
  let toStudent: OrderMessage | null = null;

  if (type === "INSERT") {
    toTenant.push(tenantMessages.newOrder(order.order_no, order.slot_at));
  } else {
    if (old?.status !== order.status) {
      toStudent = studentMessage(order, shop.name, shop.location ?? shop.address ?? shop.name);
      if (order.status === "cancelled" && order.cancel_reason === "student") {
        toTenant.push(tenantMessages.studentCancelled(order.order_no));
      }
      if (order.status === "cancelled" && order.cancel_reason === "not_accepted") {
        toTenant.push(tenantMessages.autoCancelled(order.order_no));
      }
    }
    if (changed("paid_at")) toTenant.push(tenantMessages.paid(order.order_no));
    // the shop rejected the proof: paid_at went back to null
    if (old?.paid_at && !order.paid_at && order.payment_rejected_at) {
      toStudent = paymentRejectedMessage(order, shop.name);
    }
    if (changed("received_at")) toTenant.push(tenantMessages.received(order.order_no));
    if (changed("issue_reported_at")) toTenant.push(tenantMessages.issue(order.order_no));
  }

  await Promise.all([
    ...toTenant.map((m) => pushToUser(shop.owner_id, m, "/dashboard")),
    toStudent && order.student_id ? pushToUser(order.student_id, toStudent, "/orders") : null,
  ]);
  return Response.json({ sent: toTenant.length + (toStudent ? 1 : 0) });
}

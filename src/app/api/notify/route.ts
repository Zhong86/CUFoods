import { timingSafeEqual } from "node:crypto";
import { formatPrice } from "@/lib/format";
import {
  paymentRejectedMessage,
  studentMessage,
  tenantMessages,
  type OrderEvent,
  type OrderMessage,
} from "@/lib/order-messages";
import { FULFILLMENT_OPTIONS } from "@/lib/scheduling";
import { PAYMENT_LABEL } from "@/lib/order-status";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PaymentMethod } from "@/lib/types";
import { sendWhatsApp, waConfigured } from "@/lib/wa-harness";

interface OrderRow extends OrderEvent {
  order_no: number;
  student_id: string | null;
  tenant_id: string;
  slot_at: string;
  total: number;
  notes: string | null;
  delivery_address: string | null;
  payment_reject_count?: number;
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

/** "*Title*\nbody\n\nlink": WhatsApp shows *…* in bold. */
function text(message: OrderMessage, link: string, details: string[] = []) {
  return [`*${message.title}*`, message.body, ...details, "", link].join("\n");
}

/**
 * Called by the database (private.notify_order_change, via pg_net) whenever an order
 * is placed or changes in a way someone should hear about. Tells the shop and the
 * student on WhatsApp, through our WA harness: the shop on its WhatsApp number (or the
 * owner's phone) only about orders to accept and re-sent payment proofs; the student
 * on the phone in their account about their order's progress.
 */
export async function POST(request: Request) {
  if (!secretMatches(request.headers.get("x-push-secret"))) {
    return new Response("Forbidden", { status: 403 });
  }
  const supabase = createAdminClient();
  if (!waConfigured || !supabase) return Response.json({ skipped: "WhatsApp not configured" });

  const { type, record: order, old_record: old } = (await request.json()) as Hook;
  const changed = (field: keyof OrderRow) =>
    type === "UPDATE" && !old?.[field] && Boolean(order[field]);
  // the database calls the site's own address, so links point back to the same site
  const site = new URL(request.url).origin;

  const { data: shop } = await supabase
    .from("tenants")
    .select("name, location, address, contact_phone, wa_notify, owner:profiles(phone)")
    .eq("id", order.tenant_id)
    .maybeSingle<{
      name: string;
      location: string | null;
      address: string | null;
      contact_phone: string | null;
      wa_notify: boolean;
      owner: { phone: string | null } | null;
    }>();
  if (!shop) return Response.json({ sent: 0 });

  const toShop: string[] = [];
  let toStudent: string | null = null;
  const dashboard = `${site}/dashboard`;
  const orders = `${site}/orders`;

  const online = order.payment_method !== "cash";
  // The shop hears about an order once it can act on it: a cash order when it's placed, an
  // online one (QRIS / transfer) when the student has paid. A proof sent again after the
  // shop rejected one is the only other shop message.
  const readyForShop =
    type === "INSERT" ? !online : changed("paid_at") && !order.payment_reject_count;
  if (readyForShop) {
    // what was ordered, so the shop can start without opening the site. Read fresh: an
    // INSERT event was raised before place_order added the items and the total (pg_net
    // only calls after the order is saved, so they're there now)
    const [{ data: items }, { data: saved }, { data: student }] = await Promise.all([
      supabase
        .from("order_items")
        .select("name, quantity")
        .eq("order_id", order.id)
        .returns<{ name: string; quantity: number }[]>(),
      supabase.from("orders").select("total").eq("id", order.id).maybeSingle<{ total: number }>(),
      order.student_id
        ? supabase.from("profiles").select("full_name").eq("id", order.student_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const option = FULFILLMENT_OPTIONS.find((f) => f.value === order.fulfillment)?.label;
    const payment = PAYMENT_LABEL[order.payment_method as PaymentMethod];
    toShop.push(
      text(
        tenantMessages.newOrder(order.order_no, order.slot_at),
        `Terima di Dasbor: ${dashboard}`,
        [
          "",
          ...(items ?? []).map((i) => `${i.quantity}× ${i.name}`),
          `Total ${formatPrice(saved?.total ?? order.total)} · ${online ? `${payment}, sudah dibayar (cek bukti di Dasbor)` : payment} · ${option}`,
          ...(student?.full_name ? [`Pemesan: ${student.full_name}`] : []),
          ...(order.delivery_address ? [`Antar ke: ${order.delivery_address}`] : []),
          ...(order.notes ? [`Catatan: ${order.notes}`] : []),
        ],
      ),
    );
  } else if (changed("paid_at")) {
    toShop.push(text(tenantMessages.paid(order.order_no), dashboard));
  }

  if (type === "UPDATE") {
    if (old?.status !== order.status) {
      const message = studentMessage(order, shop.name, shop.location ?? shop.address ?? shop.name);
      if (message) toStudent = text(message, orders);
    }
    // the shop rejected the proof: paid_at went back to null
    if (old?.paid_at && !order.paid_at && order.payment_rejected_at) {
      toStudent = text(paymentRejectedMessage(order, shop.name), orders);
    }
  }

  // whoever switched WhatsApp alerts off gets no number, so nothing is sent to them
  let studentPhone: string | null = null;
  if (toStudent && order.student_id) {
    const { data } = await supabase
      .from("profiles")
      .select("phone, wa_notify")
      .eq("id", order.student_id)
      .maybeSingle<{ phone: string | null; wa_notify: boolean }>();
    studentPhone = data?.wa_notify ? data.phone : null;
  }
  const shopPhone = shop.wa_notify ? (shop.contact_phone ?? shop.owner?.phone ?? null) : null;

  // one at a time: a burst from one WhatsApp account looks like spam
  let sent = 0;
  for (const message of toShop) if (await sendWhatsApp(shopPhone, message)) sent++;
  if (toStudent && (await sendWhatsApp(studentPhone, toStudent))) sent++;
  return Response.json({ sent });
}

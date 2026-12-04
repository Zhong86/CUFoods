// Sending web push from the server (web-push + VAPID keys from the env).
import webpush from "web-push";
import { createAdminClient } from "./supabase/admin";
import { messageTag, type OrderMessage } from "./order-messages";

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
// who push services contact about this sender (required by the protocol)
const contact = process.env.VAPID_CONTACT ?? "mailto:berlvinzhong@student.ciputra.ac.id";

export const pushConfigured = Boolean(publicKey && privateKey && process.env.SUPABASE_SERVICE_ROLE_KEY);
if (publicKey && privateKey) webpush.setVapidDetails(contact, publicKey, privateKey);

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Push one message to these browsers; returns the endpoints that are gone for good. */
export async function sendPush(subs: Subscription[], message: OrderMessage, url: string) {
  if (!publicKey || !privateKey) return [];
  const payload = JSON.stringify({ title: message.title, body: message.body, tag: messageTag(message), url });
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          // an order alert is worthless a few hours later
          { TTL: 60 * 60 * 3, urgency: "high" },
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // 404/410: the browser dropped this subscription
        if (status === 404 || status === 410) gone.push(sub.endpoint);
        else console.error("Push failed", status, (error as Error).message);
      }
    }),
  );
  return gone;
}

/** Push one message to every browser of a user; forgets browsers that unsubscribed. */
export async function pushToUser(userId: string, message: OrderMessage, url: string) {
  const supabase = createAdminClient();
  if (!supabase || !pushConfigured) return;
  const { data } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId)
    .returns<Subscription[]>();

  const gone = await sendPush(data ?? [], message, url);
  if (gone.length > 0) await supabase.from("push_subscriptions").delete().in("endpoint", gone);
}

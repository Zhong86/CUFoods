// Browser side of web push: the service worker, subscribing this browser, and local
// notifications. Everything here fails quietly: in-app alerts still work without it.
import { forgetPushSubscription, savePushSubscription } from "@/app/push/actions";
import { messageTag, type OrderMessage } from "./order-messages";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export function pushSupported() {
  return Boolean(PUBLIC_KEY) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** iPhone/iPad Safari only allows push for the site added to the home screen. */
export function needsHomeScreen() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  return ios && !window.matchMedia("(display-mode: standalone)").matches;
}

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

async function subscribe() {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY!) };
  let sub = await registration.pushManager.getSubscription();
  try {
    sub ??= await registration.pushManager.subscribe(options);
  } catch {
    // subscribed earlier with other keys: start over
    await sub?.unsubscribe();
    sub = await registration.pushManager.subscribe(options);
  }
  const { endpoint, keys } = sub.toJSON();
  if (endpoint && keys?.p256dh && keys.auth) {
    await savePushSubscription({ endpoint, p256dh: keys.p256dh, auth: keys.auth });
  }
}

/** Ask for permission (needs a click) and subscribe this browser to push. */
export async function enablePush(): Promise<NotificationPermission | "unsupported"> {
  if (!("Notification" in window)) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted" && pushSupported()) {
    try {
      await subscribe();
    } catch (error) {
      console.error("Push subscription failed", error);
    }
  }
  return permission;
}

/** On each visit: keep an already allowed browser subscribed and tied to this account. */
export async function syncPush() {
  if (!pushSupported() || Notification.permission !== "granted") return;
  try {
    await subscribe();
  } catch {
    // e.g. a private window without push: in-app alerts still work
  }
}

/** Before signing out: this browser stops getting the account's notifications. */
export async function forgetPush() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const sub = await registration?.pushManager.getSubscription();
    if (!sub) return;
    await forgetPushSubscription(sub.endpoint);
    await sub.unsubscribe();
  } catch {
    // signing out matters more than this
  }
}

/**
 * A system notification from an open tab, tagged like the push for the same event.
 * Through the service worker when there is one: phones don't allow `new Notification`.
 */
export async function showLocalNotification(message: Pick<OrderMessage, "title" | "body">, url: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const options = { body: message.body, tag: messageTag(message), icon: "/icon-192.png", data: { url } };
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) return await registration.showNotification(message.title, options);
    new Notification(message.title, options);
  } catch {
    // not allowed here: the in-app toast is still shown
  }
}

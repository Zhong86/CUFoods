"use server";

import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sendPush, type Subscription } from "@/lib/push";
import { createClient } from "@/lib/supabase/server";

export interface PushKeys {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Remember this browser for the signed-in account (it may have belonged to another). */
export async function savePushSubscription(sub: PushKeys): Promise<{ error?: string }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  if (!sub.endpoint.startsWith("https://") || !sub.p256dh || !sub.auth) return { error: "Langganan tidak valid." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: sub.p256dh,
    p_auth: sub.auth,
  });
  return error ? { error: "Gagal menyimpan notifikasi." } : {};
}

/** Stop pushing to this browser for the signed-in account (before signing out). */
export async function forgetPushSubscription(endpoint: string): Promise<void> {
  if (!(await getCurrentUser())) return;
  const supabase = await createClient();
  await supabase.rpc("forget_push_subscription", { p_endpoint: endpoint });
}

/** Seconds before the test push, enough to close the tab and see it arrive outside the site. */
const TEST_DELAY = 10;

/**
 * "Kirim notifikasi uji": pushes to the signed-in account's own browsers after a short
 * delay. Sent after replying (after()), so closing the page right away doesn't stop it.
 */
export async function sendTestPush(): Promise<{ error?: string; queued?: number; delay?: number }> {
  if (!(await getCurrentUser())) return { error: "Silakan masuk lagi." };
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return { error: "Kunci push belum diisi di server (.env)." };
  }
  const supabase = await createClient();
  // RLS: only this account's own browsers
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .returns<Subscription[]>();
  if (error) return { error: "Tabel notifikasi belum ada. Jalankan migration web push dulu." };
  if (!data?.length) return { error: "Browser ini belum terdaftar. Aktifkan notifikasi dulu." };

  after(async () => {
    await new Promise((resolve) => setTimeout(resolve, TEST_DELAY * 1000));
    await sendPush(
      data,
      {
        tone: "info",
        title: "Notifikasi CU Foods aktif 🎉",
        body: "Kabar pesananmu akan muncul seperti ini, walau situsnya ditutup.",
      },
      "/account",
    );
  });
  return { queued: data.length, delay: TEST_DELAY };
}

"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import clsx from "clsx";
import { BellRing, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  justRejected,
  paymentRejectedMessage,
  studentMessage,
  type OrderEvent,
} from "@/lib/order-messages";
import { enablePush, needsHomeScreen, showLocalNotification } from "@/lib/push-client";

interface Toast {
  key: number;
  title: string;
  body: string;
  tone: "good" | "info" | "bad";
}

// A short two-note chime with Web Audio (no sound file to load).
function chime() {
  try {
    const ctx = new AudioContext();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.4);
    });
    setTimeout(() => ctx.close(), 1200);
  } catch {
    // audio blocked until the user has interacted with the page: the toast still shows
  }
}

/**
 * Tells a signed-in student when their order changes status, on any page: an in-app
 * toast, a chime, and a system notification when the tab is in the background
 * (if they allowed notifications).
 */
export function OrderNotifier({ studentId }: { studentId: string }) {
  const router = useRouter();
  const [toasts, setToasts] = useState<Toast[]>([]);

  const onChange = useEffectEvent(async (event: OrderEvent) => {
    const supabase = createClient();
    const { data } = await supabase
      .from("orders")
      .select("tenant:tenants(name, location, address)")
      .eq("id", event.id)
      .maybeSingle<{ tenant: { name: string; location: string | null; address: string | null } | null }>();
    const shop = data?.tenant?.name ?? "Toko";
    const where = data?.tenant?.location ?? data?.tenant?.address ?? shop;
    const message = justRejected(event)
      ? paymentRejectedMessage(event, shop)
      : studentMessage(event, shop, where);
    if (!message) return;

    const key = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { ...message, key }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.key !== key)), 10_000);
    chime();
    // tagged like the web push for this event, so the two never show twice
    if (document.hidden) void showLocalNotification(message, "/orders");
    router.refresh();
  });

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`my-orders:${studentId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter: `student_id=eq.${studentId}` },
        (payload) => {
          const next = payload.new as OrderEvent;
          const before = payload.old as Partial<OrderEvent>;
          // only status changes (not e.g. "sudah bayar"), or a rejected payment proof;
          // old.status is present when the table's replica identity includes it,
          // otherwise every update is treated as new
          if (before.status && before.status === next.status && !justRejected(next)) return;
          onChange(next);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [studentId]);

  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-20 z-50 flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.key}
          role="status"
          className={clsx(
            "pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl p-4 shadow-lg",
            t.tone === "good" && "bg-green-600 text-white",
            t.tone === "info" && "bg-ink text-white",
            t.tone === "bad" && "bg-red-600 text-white",
          )}
        >
          <BellRing className="mt-0.5 size-5 shrink-0" />
          <Link href="/orders" className="min-w-0 flex-1">
            <p className="font-semibold">{t.title}</p>
            <p className="text-sm opacity-90">{t.body}</p>
          </Link>
          <button
            type="button"
            aria-label="Tutup"
            onClick={() => setToasts((list) => list.filter((x) => x.key !== t.key))}
            className="opacity-80 hover:opacity-100"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Button that asks the browser for notification permission (shown until decided). */
export function EnableNotifications() {
  const [permission, setPermission] = useState<NotificationPermission | "unsupported" | null>(null);
  const [homeScreen, setHomeScreen] = useState(false);

  useEffect(() => {
    // read after mount: Notification doesn't exist on the server
    const current = "Notification" in window ? Notification.permission : "unsupported";
    const ios = needsHomeScreen();
    queueMicrotask(() => {
      setPermission(current);
      setHomeScreen(ios);
    });
  }, []);

  // iPhone Safari: push only works from the home-screen app, so say how to get there
  if (homeScreen) {
    return (
      <p className="flex items-start gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm">
        <BellRing className="mt-0.5 size-5 shrink-0 text-brand-600" />
        <span>
          <span className="block font-semibold">Mau notifikasi di iPhone?</span>
          <span className="text-xs text-muted">
            Ketuk tombol Bagikan lalu &quot;Tambah ke Layar Utama&quot;. Buka CU Foods dari ikon itu, lalu
            aktifkan notifikasi di sini.
          </span>
        </span>
      </p>
    );
  }
  if (permission !== "default") return null;
  return (
    <button
      type="button"
      onClick={async () => setPermission(await enablePush())}
      className="flex w-full items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 text-left text-sm hover:border-brand-500"
    >
      <BellRing className="size-5 shrink-0 text-brand-600" />
      <span>
        <span className="block font-semibold">Aktifkan notifikasi pesanan</span>
        <span className="text-xs text-muted">
          Dapat kabar saat pesananmu diterima atau siap, walau situsnya sedang ditutup.
        </span>
      </span>
    </button>
  );
}

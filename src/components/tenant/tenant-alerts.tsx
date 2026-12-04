"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import clsx from "clsx";
import { Bell, BellOff, Volume2, VolumeX, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  TIME_ZONE,
  WEEKDAYS,
  formatSlot,
  minutesInJakarta,
  nextOpenWeekday,
  timeToMinutes,
  todayInJakarta,
  weekdayInJakarta,
} from "@/lib/scheduling";
import { useNowMinutes, useWeekday } from "@/lib/use-now";

export interface AlertShop {
  id: string;
  name: string;
  openTime: string;
  closeTime: string;
  closedWeekdays: number[];
  /** pickup date and hours of the shop's pre-order; null in cycle mode */
  preOrder: string | null;
}

interface ChangedOrder {
  id: string;
  order_no: number;
  paid_at: string | null;
  received_at: string | null;
  issue_reported_at: string | null;
}

interface Toast {
  id: number;
  title: string;
  body: string;
}

const SOUND_KEY = "cufoods:alert-sound";
// pre-orders arrive for a later day
const dayFormat = new Intl.DateTimeFormat("id-ID", {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "short",
});
const REMINDER_LEAD = 15; // minutes before opening/closing

/**
 * Free, in-browser alerts for the tenant while any dashboard page is open (also in a
 * background tab): a sound, a system notification and a count in the tab title for
 * each new order, plus reminders around opening and closing time.
 */
export function TenantAlerts({ shop }: { shop: AlertShop }) {
  const now = useNowMinutes();
  const today = useWeekday();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const [soundOn, setSoundOn] = useState(true);
  const unseen = useRef(0);
  const audio = useRef<AudioContext | null>(null);

  // read browser-only settings after mount
  useEffect(() => {
    queueMicrotask(() => {
      setPermission("Notification" in window ? Notification.permission : "unsupported");
      try {
        setSoundOn(localStorage.getItem(SOUND_KEY) !== "off");
      } catch {
        // storage blocked: keep the default
      }
    });
  }, []);

  // browsers only allow sound after the user has interacted with the page once
  useEffect(() => {
    const unlock = () => {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // the tab title shows how many orders arrived while the tab wasn't looked at
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\) /, "");
    const reset = () => {
      if (document.visibilityState === "visible") {
        unseen.current = 0;
        document.title = base;
      }
    };
    document.addEventListener("visibilitychange", reset);
    window.addEventListener("focus", reset);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      window.removeEventListener("focus", reset);
    };
  }, []);

  const notify = useEffectEvent((title: string, body: string, withSound: boolean) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, title, body }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 10_000);

    if (withSound && soundOn && audio.current) chime(audio.current);
    if (permission === "granted") {
      new Notification(title, { body, icon: "/icon.png", tag: `${title}-${body}` });
    }
  });

  const onNewOrder = useEffectEvent((row: { order_no: number; slot_at: string }) => {
    const at = new Date(row.slot_at);
    const slot = formatSlot(minutesInJakarta(at));
    const when =
      todayInJakarta(at) === todayInJakarta() ? `pukul ${slot}` : `${dayFormat.format(at)} ${slot}`;
    notify(`Pesanan baru #${row.order_no}`, `Untuk ${when}. Terima dalam 15 menit sebelum slot.`, true);
    if (document.visibilityState !== "visible") {
      unseen.current += 1;
      document.title = `(${unseen.current}) ${document.title.replace(/^\(\d+\) /, "")}`;
    }
  });

  // Things the student does to an existing order. An UPDATE only carries the new row, so
  // a fresh timestamp marks what just happened; `seen` keeps each event to one alert.
  const seen = useRef(new Set<string>());
  const onOrderChange = useEffectEvent((row: ChangedOrder) => {
    const fresh = (at: string | null) => at !== null && Date.now() - new Date(at).getTime() < 60_000;
    const once = (key: string) => !seen.current.has(key) && Boolean(seen.current.add(key));
    if (fresh(row.paid_at) && once(`paid:${row.id}:${row.paid_at}`)) {
      notify(
        `Bukti bayar masuk #${row.order_no}`,
        "Cek buktinya di Dasbor dan cocokkan dengan mutasi rekening/e-wallet.",
        true,
      );
    }
    if (fresh(row.received_at) && once(`received:${row.id}`)) {
      notify(`Pesanan #${row.order_no} sudah diterima`, "Pelanggan mengonfirmasi pesanannya sampai.", false);
    }
    if (fresh(row.issue_reported_at) && once(`issue:${row.id}`)) {
      notify(`Laporan untuk #${row.order_no}`, "Pelanggan melaporkan masalah. Cek di Dasbor.", true);
    }
  });

  // new orders and student actions for this shop (Realtime, RLS-checked)
  useEffect(() => {
    const supabase = createClient();
    const filter = `tenant_id=eq.${shop.id}`;
    const channel = supabase
      .channel(`alerts:${shop.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "orders", filter },
        (payload) => onNewOrder(payload.new as { order_no: number; slot_at: string }),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter },
        (payload) => onOrderChange(payload.new as ChangedOrder),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [shop.id]);

  // opening / closing reminders, each at most once per day
  const open = timeToMinutes(shop.openTime);
  const close = timeToMinutes(shop.closeTime);
  const checkReminders = useEffectEvent(() => {
    const date = new Date();
    // a pre-order has no daily opening hours to be reminded of
    if (shop.preOrder || shop.closedWeekdays.includes(weekdayInJakarta(date))) return;
    const minutes = minutesInJakarta(date);
    const reminders: [number, string, string][] = [
      [open - REMINDER_LEAD, "Toko buka 15 menit lagi", `${shop.name} buka pukul ${formatSlot(open)}.`],
      [open, "Toko sudah buka", "Pesanan mahasiswa mulai bisa masuk sekarang."],
      [close - REMINDER_LEAD, "Toko tutup 15 menit lagi", `Selesaikan pesanan sebelum ${formatSlot(close)}.`],
      [close, "Toko sudah tutup", "Cek pesanan yang belum selesai di Dasbor."],
    ];
    for (const [at, title, body] of reminders) {
      // fire within the 2 minutes after the moment (checked every 30s)
      if (minutes < at || minutes > at + 2) continue;
      const key = `cufoods:reminder:${shop.id}:${todayInJakarta(date)}:${at}`;
      try {
        if (localStorage.getItem(key)) continue;
        localStorage.setItem(key, "1");
      } catch {
        // storage blocked: may repeat within the window, which is harmless
      }
      notify(title, body, true);
    }
  });
  useEffect(() => {
    const first = setTimeout(checkReminders, 1000);
    const id = setInterval(checkReminders, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  async function enableNotifications() {
    if (!("Notification" in window)) return;
    setPermission(await Notification.requestPermission());
    audio.current ??= new AudioContext();
    void audio.current.resume();
  }

  function toggleSound() {
    const next = !soundOn;
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    } catch {
      // storage blocked: the choice lasts for this visit
    }
    if (next && audio.current) chime(audio.current);
  }

  const status = shop.preOrder
    ? { text: `Pre-order · ambil ${shop.preOrder}`, tone: "bg-brand-50 text-brand-700", dot: "bg-brand-500" }
    : shopStatus(now, today, open, close, shop.closedWeekdays);

  return (
    <>
      <div
        className={clsx(
          "mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-2.5 text-sm",
          status.tone,
        )}
      >
        <span className="flex items-center gap-2 font-medium">
          <span className={clsx("size-2.5 rounded-full", status.dot)} />
          {status.text}
        </span>
        <span className="ml-auto flex items-center gap-1">
          {permission === "default" && (
            <button
              type="button"
              onClick={enableNotifications}
              className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-xs font-semibold shadow-sm hover:bg-zinc-50"
            >
              <Bell className="size-3.5" /> Aktifkan notifikasi
            </button>
          )}
          {permission === "denied" && (
            <span
              className="inline-flex items-center gap-1 text-xs opacity-80"
              title="Izinkan notifikasi untuk situs ini di pengaturan browser"
            >
              <BellOff className="size-3.5" /> Notifikasi diblokir browser
            </span>
          )}
          <button
            type="button"
            onClick={toggleSound}
            aria-label={soundOn ? "Matikan suara" : "Nyalakan suara"}
            title={soundOn ? "Suara pesanan baru: nyala" : "Suara pesanan baru: mati"}
            className="grid size-8 place-items-center rounded-full hover:bg-white/60"
          >
            {soundOn ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
          </button>
        </span>
      </div>

      <div className="pointer-events-none fixed top-20 right-4 z-50 flex w-80 max-w-[calc(100%-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className="card pointer-events-auto flex items-start gap-3 border-l-4 border-brand-500 p-3"
          >
            <Bell className="mt-0.5 size-4 shrink-0 text-brand-600" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{t.title}</p>
              <p className="text-xs text-muted">{t.body}</p>
            </div>
            <button
              type="button"
              aria-label="Tutup"
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
              className="grid size-6 place-items-center rounded-full hover:bg-zinc-100"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function shopStatus(
  now: number | null,
  today: number | null,
  open: number,
  close: number,
  closedWeekdays: number[],
) {
  if (now === null || today === null) {
    return { text: "Memuat status toko…", tone: "bg-zinc-100 text-zinc-700", dot: "bg-zinc-400" };
  }
  const tomorrow = nextOpenWeekday(closedWeekdays, (today + 1) % 7);
  const reopen =
    tomorrow === null
      ? ""
      : tomorrow === (today + 1) % 7
        ? `buka besok ${formatSlot(open)}`
        : `buka ${WEEKDAYS[tomorrow]} ${formatSlot(open)}`;

  if (closedWeekdays.includes(today)) {
    return {
      text: `Libur hari ini (${WEEKDAYS[today]}) · ${reopen}`,
      tone: "bg-red-50 text-red-800",
      dot: "bg-red-500",
    };
  }
  if (now < open) {
    return {
      text: `Belum buka · buka ${formatSlot(open)}`,
      tone: "bg-amber-50 text-amber-900",
      dot: "bg-amber-500",
    };
  }
  if (now >= close) {
    return { text: `Sudah tutup · ${reopen}`, tone: "bg-zinc-100 text-zinc-700", dot: "bg-zinc-400" };
  }
  return {
    text: `Buka · tutup ${formatSlot(close)}`,
    tone: "bg-green-50 text-green-900",
    dot: "animate-pulse bg-green-500",
  };
}

/** Two short rising tones, generated so no sound file is needed. */
function chime(ctx: AudioContext) {
  const start = ctx.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t = start + i * 0.18;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  });
}

"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Send } from "lucide-react";
import { sendTestPush } from "@/app/push/actions";
import { enablePush, needsHomeScreen, pushSupported } from "@/lib/push-client";

type State = "loading" | "unsupported" | "home-screen" | NotificationPermission;

/** Akun → Notifikasi: turn web push on for this browser and send a test to it. */
export function PushSettings() {
  const [state, setState] = useState<State>("loading");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    // browser-only checks, after mount
    const next: State = needsHomeScreen()
      ? "home-screen"
      : !pushSupported()
        ? "unsupported"
        : Notification.permission;
    queueMicrotask(() => setState(next));
  }, []);

  function enable() {
    startTransition(async () => {
      const permission = await enablePush();
      setState(permission === "unsupported" ? "unsupported" : permission);
    });
  }

  function test() {
    setResult(null);
    startTransition(async () => {
      const res = await sendTestPush();
      setResult(
        res.error
          ? { ok: false, text: res.error }
          : {
              ok: true,
              text: `Terkirim dalam ${res.delay} detik. Tutup tab ini atau pindah aplikasi sekarang, notifikasinya akan muncul di luar situs.`,
            },
      );
    });
  }

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 size-5 shrink-0 text-brand-600" />
        <div>
          <h2 className="font-semibold">Notifikasi</h2>
          <p className="text-sm text-muted">Kabar pesanan muncul di HP/laptop walau situsnya ditutup.</p>
        </div>
      </div>

      {state === "home-screen" && (
        <p className="rounded-lg bg-brand-50 p-3 text-sm">
          Di iPhone: ketuk Bagikan → &quot;Tambah ke Layar Utama&quot;, lalu buka CU Foods dari ikon itu dan aktifkan
          di sini.
        </p>
      )}
      {state === "unsupported" && (
        <p className="rounded-lg bg-surface p-3 text-sm text-muted">Browser ini tidak mendukung notifikasi push.</p>
      )}
      {state === "denied" && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Notifikasi diblokir. Izinkan lewat ikon gembok di samping alamat situs, lalu muat ulang halaman.
        </p>
      )}
      {state === "default" && (
        <button
          type="button"
          disabled={pending}
          onClick={enable}
          className="w-full rounded-xl bg-brand-500 py-2.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-60"
        >
          Aktifkan notifikasi
        </button>
      )}
      {state === "granted" && (
        <button
          type="button"
          disabled={pending}
          onClick={test}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-500 py-2.5 text-sm font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-60"
        >
          <Send className="size-4" /> {pending ? "Mengirim…" : "Kirim notifikasi uji"}
        </button>
      )}
      {result && (
        <p
          role="status"
          className={`rounded-lg p-3 text-sm ${result.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700"}`}
        >
          {result.text}
        </p>
      )}
    </section>
  );
}

// Fixed-window rate limiting for server actions that run before sign-in (login, sign-up,
// password reset). Counts live in this server's memory: enough to stop one client
// hammering a form, not a shared limit across instances. Supabase Auth has its own
// limits behind this, and orders are limited in the database (check_order_rate_limit).
import { headers } from "next/headers";

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();
let lastSweep = 0;

/** drop expired windows now and then so the map doesn't grow forever */
function sweep(now: number) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [key, w] of windows) if (w.resetAt <= now) windows.delete(key);
}

/**
 * Count one attempt against `key`. Returns how many seconds to wait when the limit
 * is already used up, or 0 when the attempt is allowed.
 */
export function hit(key: string, limit: number, windowSeconds: number): number {
  const now = Date.now();
  sweep(now);
  const w = windows.get(key);
  if (!w || w.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return 0;
  }
  if (w.count >= limit) return Math.ceil((w.resetAt - now) / 1000);
  w.count++;
  return 0;
}

/** The caller's IP as reported by the proxy in front of the app. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "unknown";
}

export interface Limit {
  key: string;
  limit: number;
  windowSeconds: number;
}

/** Check several limits at once; every one is counted. Returns the longest wait, or 0. */
export function hitAll(limits: Limit[]): number {
  return Math.max(0, ...limits.map((l) => hit(l.key, l.limit, l.windowSeconds)));
}

/** "Terlalu banyak percobaan…" with the wait rounded up to minutes. */
export function tooManyMessage(waitSeconds: number) {
  const minutes = Math.max(1, Math.ceil(waitSeconds / 60));
  return `Terlalu banyak percobaan. Coba lagi dalam ${minutes} menit.`;
}

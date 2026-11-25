"use client";

import { useSyncExternalStore } from "react";
import { minutesInJakarta, weekdayInJakarta } from "./scheduling";

function subscribe(onChange: () => void) {
  const id = setInterval(onChange, 30_000);
  return () => clearInterval(id);
}

/**
 * Current minute-of-day in WIB, updated every 30s.
 * Returns null during SSR so slot lists render only on the client.
 */
export function useNowMinutes(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => minutesInJakarta(new Date()),
    () => null,
  );
}

/** Today's weekday in WIB (0 = Sunday), or null during SSR. */
export function useWeekday(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => weekdayInJakarta(new Date()),
    () => null,
  );
}

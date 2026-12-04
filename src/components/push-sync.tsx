"use client";

import { useEffect } from "react";
import { syncPush } from "@/lib/push-client";

/** Renders nothing: keeps this browser's push subscription on the signed-in account. */
export function PushSync({ userId }: { userId: string }) {
  useEffect(() => {
    void syncPush();
  }, [userId]);
  return null;
}

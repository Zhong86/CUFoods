"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { logout } from "@/app/auth/actions";
import { forgetPush } from "@/lib/push-client";

/** Signs out after this browser stops getting the account's push notifications. */
export function LogoutButton({ className }: { className?: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await forgetPush();
          await logout();
        })
      }
      className={className}
    >
      <LogOut className="size-4" /> {pending ? "Keluar…" : "Keluar"}
    </button>
  );
}

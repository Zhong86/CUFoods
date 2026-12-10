"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { logout } from "@/app/auth/actions";

/** Signs out. */
export function LogoutButton({ className }: { className?: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await logout();
        })
      }
      className={className}
    >
      <LogOut className="size-4" /> {pending ? "Keluar…" : "Keluar"}
    </button>
  );
}

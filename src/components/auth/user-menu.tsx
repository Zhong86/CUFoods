"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, LayoutDashboard, LogOut, Receipt, ShieldCheck, UserRound } from "lucide-react";
import { logout } from "@/app/auth/actions";
import type { Role } from "@/lib/types";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function UserMenu({ name, email, role }: { name: string; email: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-brand-50";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1 rounded-full p-0.5 pr-1.5 hover:bg-brand-50"
      >
        <span className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-white">
          {initials(name || email)}
        </span>
        <ChevronDown className="size-4 text-muted" />
      </button>

      {open && (
        <div
          role="menu"
          onClick={() => setOpen(false)}
          className="card absolute right-0 mt-2 w-56 p-1.5"
        >
          <div className="border-b border-line px-3 pt-1 pb-2">
            <p className="truncate text-sm font-semibold">{name || "Your account"}</p>
            <p className="truncate text-xs text-muted">{email}</p>
            <span className="mt-1 inline-block rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 uppercase">
              {role}
            </span>
          </div>
          <Link href="/account" role="menuitem" className={`${item} mt-1`}>
            <UserRound className="size-4" /> My account
          </Link>
          <Link href="/orders" role="menuitem" className={item}>
            <Receipt className="size-4" /> My orders
          </Link>
          {role === "tenant" && (
            <Link href="/dashboard" role="menuitem" className={item}>
              <LayoutDashboard className="size-4" /> Tenant dashboard
            </Link>
          )}
          {role === "admin" && (
            <Link href="/admin" role="menuitem" className={item}>
              <ShieldCheck className="size-4" /> Tenant approvals
            </Link>
          )}
          <form action={logout}>
            <button type="submit" role="menuitem" className={`${item} w-full text-red-600`}>
              <LogOut className="size-4" /> Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

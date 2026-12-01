"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Compass,
  History,
  Info,
  LayoutDashboard,
  LogOut,
  Receipt,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { logout } from "@/app/auth/actions";
import type { Role } from "@/lib/types";
import { InfoDialog } from "../info-dialog";

const ROLE_LABEL: Record<Role, string> = { student: "Mahasiswa", tenant: "Tenant", admin: "Admin" };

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
  const [infoOpen, setInfoOpen] = useState(false);
  const [loggingOut, startLogout] = useTransition();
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

  const item = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-brand-50";
  const close = () => setOpen(false);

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
        <div role="menu" className="card absolute right-0 z-40 mt-2 w-60 p-1.5">
          <div className="border-b border-line px-3 pt-1 pb-2">
            <p className="truncate text-sm font-semibold">{name || "Akun kamu"}</p>
            <p className="truncate text-xs text-muted">{email}</p>
            <span className="mt-1 inline-block rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700 uppercase">
              {ROLE_LABEL[role]}
            </span>
          </div>
          <Link href="/account" role="menuitem" onClick={close} className={`${item} mt-1`}>
            <UserRound className="size-4" /> Akun saya
          </Link>
          {role === "tenant" ? (
            <Link href="/dashboard" role="menuitem" onClick={close} className={item}>
              <LayoutDashboard className="size-4" /> Dasbor tenant
            </Link>
          ) : (
            <>
              <Link href="/orders" role="menuitem" onClick={close} className={item}>
                <Receipt className="size-4" /> Pesanan saya
              </Link>
              <Link href="/orders/history" role="menuitem" onClick={close} className={item}>
                <History className="size-4" /> Riwayat pesanan
              </Link>
            </>
          )}
          {role === "tenant" && (
            <Link href="/dashboard?tour=1" role="menuitem" onClick={close} className={item}>
              <Compass className="size-4" /> Panduan dasbor
            </Link>
          )}
          {role === "admin" && (
            <Link href="/admin" role="menuitem" onClick={close} className={item}>
              <ShieldCheck className="size-4" /> Persetujuan tenant
            </Link>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              setInfoOpen(true);
            }}
            className={item}
          >
            <Info className="size-4" /> Info
          </button>
          {/* Called directly: a <form> inside the menu would unmount before it submits. */}
          <button
            type="button"
            role="menuitem"
            disabled={loggingOut}
            onClick={() => startLogout(() => logout())}
            className={`${item} text-red-600 disabled:opacity-60`}
          >
            <LogOut className="size-4" /> {loggingOut ? "Keluar…" : "Keluar"}
          </button>
        </div>
      )}

      <InfoDialog open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  );
}

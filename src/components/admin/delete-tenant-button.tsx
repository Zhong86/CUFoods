"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deleteTenant } from "@/app/admin/actions";
import { ConfirmDialog } from "../confirm-dialog";

/** Admin: delete a shop and everything in it, after one confirmation. */
export function DeleteTenantButton({ tenantId, name }: { tenantId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => setOpen(true)}
        aria-label={`Hapus ${name}`}
        title="Hapus toko"
        className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:border-red-400 hover:text-red-600 disabled:opacity-50"
      >
        <Trash2 className={pending ? "size-4 animate-pulse" : "size-4"} />
      </button>
      {error && <p className="w-full text-right text-xs text-red-600">{error}</p>}

      <ConfirmDialog
        open={open}
        title={`Hapus ${name}?`}
        body={
          <>
            Toko ini dihapus permanen bersama <b>semua pesanannya</b> (termasuk yang belum
            selesai), menu, ulasan, bukti bayar dan fotonya. Akun pemiliknya tetap ada. Tidak bisa
            dibatalkan.
          </>
        }
        confirmLabel="Hapus permanen"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          setError(null);
          startTransition(async () => {
            const result = await deleteTenant(tenantId);
            if (result.error) setError(result.error);
          });
        }}
      />
    </>
  );
}

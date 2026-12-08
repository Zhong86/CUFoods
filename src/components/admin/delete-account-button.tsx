"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deleteAccount } from "@/app/admin/actions";
import { ConfirmDialog } from "../confirm-dialog";

/** Admin: delete an account with its orders and shop, after one confirmation. */
export function DeleteAccountButton({
  userId,
  name,
  shopName,
  orderCount,
}: {
  userId: string;
  name: string;
  /** the shop this account owns, if any: it goes too */
  shopName: string | null;
  /** orders this account placed as a student */
  orderCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => setOpen(true)}
        aria-label={`Hapus akun ${name}`}
        title="Hapus akun"
        className="grid size-8 place-items-center rounded-lg border border-line text-muted hover:border-red-400 hover:text-red-600 disabled:opacity-50"
      >
        <Trash2 className={pending ? "size-4 animate-pulse" : "size-4"} />
      </button>
      {error && <p className="w-full text-right text-xs text-red-600">{error}</p>}

      <ConfirmDialog
        open={open}
        title={`Hapus akun ${name}?`}
        body={
          <>
            Akun ini dihapus permanen bersama <b>{orderCount} pesanannya</b> (termasuk yang belum
            selesai), ulasan dan keranjangnya
            {shopName && (
              <>
                , juga toko <b>{shopName}</b> dengan semua pesanan, menu dan fotonya
              </>
            )}
            . Tidak bisa dibatalkan.
          </>
        }
        confirmLabel="Hapus permanen"
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          setError(null);
          startTransition(async () => {
            const result = await deleteAccount(userId);
            if (result.error) setError(result.error);
          });
        }}
      />
    </>
  );
}

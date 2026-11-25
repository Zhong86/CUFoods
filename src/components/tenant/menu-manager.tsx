"use client";

import { useActionState, useState, useTransition } from "react";
import clsx from "clsx";
import { Eye, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import type { MenuItem } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { useSubmitWithoutReset } from "@/lib/use-submit-without-reset";
import { deleteMenuItem, saveMenuItem, setItemAvailable } from "@/app/dashboard/menu/actions";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { FoodImage } from "../food-image";
import { ImageUpload } from "./image-upload";

type Editing = MenuItem | "new" | null;

export function MenuManager({ tenantId, items }: { tenantId: string; items: MenuItem[] }) {
  const [editing, setEditing] = useState<Editing>(items.length === 0 ? "new" : null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">
            Menu <span className="text-muted">({items.length})</span>
          </h2>
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-600"
          >
            <Plus className="size-4" /> Tambah menu
          </button>
        </div>

        {items.length === 0 ? (
          <p className="card p-6 text-center text-sm text-muted">
            Belum ada menu. Tambahkan menu pertamamu untuk mulai menerima pesanan.
          </p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <MenuRow
                key={item.id}
                item={item}
                active={editing !== "new" && editing?.id === item.id}
                onEdit={() => setEditing(item)}
              />
            ))}
          </ul>
        )}
      </section>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        {editing ? (
          <ItemEditor
            // remount per item so the form starts from that item's values
            key={editing === "new" ? "new" : editing.id}
            tenantId={tenantId}
            item={editing === "new" ? null : editing}
            onDone={() => setEditing(null)}
          />
        ) : (
          <p className="card p-6 text-center text-sm text-muted">
            Pilih menu untuk diubah, atau tambah yang baru.
          </p>
        )}
      </aside>
    </div>
  );
}

function MenuRow({
  item,
  active,
  onEdit,
}: {
  item: MenuItem;
  active: boolean;
  onEdit: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <li
      className={clsx(
        "card flex items-center gap-3 p-3",
        active && "ring-2 ring-brand-500",
        pending && "opacity-60",
      )}
    >
      <FoodImage
        src={item.image_url}
        name={item.name}
        className={clsx("size-16 shrink-0 rounded-lg", !item.is_available && "grayscale")}
        emojiClassName="text-3xl"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {item.name}
          {!item.is_available && (
            <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-muted">disembunyikan</span>
          )}
        </p>
        <p className="text-sm text-brand-600">{formatPrice(item.price)}</p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          label={item.is_available ? "Sembunyikan dari menu" : "Tampilkan di menu"}
          disabled={pending}
          onClick={() =>
            startTransition(() => setItemAvailable(item.id, !item.is_available))
          }
        >
          {item.is_available ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
        </IconButton>
        <IconButton label="Ubah" disabled={pending} onClick={onEdit}>
          <Pencil className="size-4" />
        </IconButton>
        <IconButton
          label="Hapus"
          disabled={pending}
          danger
          onClick={() => {
            if (!confirm(`Hapus "${item.name}"? Ini tidak bisa dibatalkan.`)) return;
            setError(null);
            startTransition(async () => {
              const result = await deleteMenuItem(item.id);
              if (result.error) setError(result.error);
            });
          }}
        >
          <Trash2 className="size-4" />
        </IconButton>
      </div>
    </li>
  );
}

function ItemEditor({
  tenantId,
  item,
  onDone,
}: {
  tenantId: string;
  item: MenuItem | null;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(saveMenuItem, {});
  const submit = useSubmitWithoutReset(action);
  const [name, setName] = useState(item?.name ?? "");
  const [available, setAvailable] = useState(item?.is_available ?? true);
  const v = state.values;

  if (state.message) {
    return <SavedNotice message={state.message} onDone={onDone} />;
  }

  return (
    <form onSubmit={submit} className="card space-y-3 p-5">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{item ? "Ubah menu" : "Menu baru"}</h2>
        <button type="button" onClick={onDone} className="text-sm text-muted hover:text-ink">
          Tutup
        </button>
      </div>
      {item && <input type="hidden" name="id" value={item.id} />}
      <input type="hidden" name="is_available" value={String(available)} />

      <ImageUpload tenantId={tenantId} name={name} initialUrl={v?.image_url ?? item?.image_url ?? null} />

      <label className="block text-xs text-muted">
        Nama
        <input
          name="name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nasi Goreng Spesial"
          className="input mt-1 text-sm text-ink"
        />
      </label>
      <label className="block text-xs text-muted">
        Harga (Rp)
        <input
          name="price"
          required
          inputMode="numeric"
          defaultValue={v?.price ?? item?.price ?? ""}
          placeholder="25000"
          className="input mt-1 text-sm text-ink"
        />
      </label>
      <label className="block text-xs text-muted">
        Deskripsi
        <textarea
          name="description"
          rows={2}
          maxLength={300}
          defaultValue={v?.description ?? item?.description ?? ""}
          placeholder="Nasi goreng, telur, sate ayam"
          className="input mt-1 text-sm text-ink"
        />
      </label>
      <label className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm">
        <span>Bisa dipesan</span>
        <input
          type="checkbox"
          checked={available}
          onChange={(e) => setAvailable(e.target.checked)}
          className="size-4 accent-brand-500"
        />
      </label>

      <FormAlert state={state} />
      <SubmitButton pending={pending}>{item ? "Simpan perubahan" : "Tambah ke menu"}</SubmitButton>
    </form>
  );
}

function SavedNotice({ message, onDone }: { message: string; onDone: () => void }) {
  return (
    <div className="card space-y-3 p-5 text-center">
      <p className="text-sm text-green-700">{message}</p>
      <button
        type="button"
        onClick={onDone}
        className="text-sm text-brand-600 hover:underline"
      >
        Selesai
      </button>
    </div>
  );
}

function IconButton({
  label,
  danger,
  ...props
}: { label: string; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...props}
      className={clsx(
        "grid size-8 place-items-center rounded-lg text-muted hover:bg-brand-50",
        danger ? "hover:text-red-600" : "hover:text-ink",
      )}
    />
  );
}

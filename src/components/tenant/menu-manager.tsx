"use client";

import { useActionState, useState, useTransition } from "react";
import clsx from "clsx";
import { CalendarClock, Eye, EyeOff, Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import Link from "next/link";
import type { MenuItem, MenuType, Tenant } from "@/lib/types";
import { formatPrice } from "@/lib/format";
import { MAX_PO_STOCK } from "@/lib/menu-form";
import {
  formatPoMoment,
  formatPoPickup,
  isPoItem,
  poPhase,
  toLocalInput,
  type PoPhase,
} from "@/lib/pre-order";
import { todayInJakarta } from "@/lib/scheduling";
import { useNowMinutes } from "@/lib/use-now";
import { useSubmitWithoutReset } from "@/lib/use-submit-without-reset";
import { deleteMenuItem, saveMenuItem, setItemAvailable } from "@/app/dashboard/menu/actions";
import { FormAlert, SubmitButton } from "../auth/form-ui";
import { FoodImage } from "../food-image";
import { ImageUpload } from "./image-upload";

type Editing = MenuItem | "new" | null;

interface MenuShop extends Pick<Tenant, "id" | "open_time" | "close_time"> {
  /** has QRIS or a bank account: needed for PO items, which are paid first */
  paysOnline: boolean;
  /** where the shop's payment settings are: its own Pengaturan, or the admin's page */
  settingsHref?: string;
}

const TYPES: { value: MenuType; label: string; body: string; Icon: typeof Repeat }[] = [
  {
    value: "regular",
    label: "Menu tetap",
    body: "Selalu ada. Mahasiswa memilih jam hari ini.",
    Icon: Repeat,
  },
  {
    value: "po",
    label: "Pre-order (PO)",
    body: "Dibuka di rentang tanggal, diambil di satu tanggal. Bayar dulu.",
    Icon: CalendarClock,
  },
];

const PHASE_LABEL: Record<PoPhase, string> = {
  upcoming: "belum dibuka",
  open: "dibuka",
  closed: "ditutup",
};

export function MenuManager({
  shop,
  items,
  poSold,
}: {
  shop: MenuShop;
  items: MenuItem[];
  /** portions sold of each PO item for its current pickup date */
  poSold: Record<string, number>;
}) {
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
                shop={shop}
                sold={poSold[item.id] ?? 0}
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
            shop={shop}
            item={editing === "new" ? null : editing}
            sold={editing === "new" ? 0 : (poSold[editing.id] ?? 0)}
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
  shop,
  sold,
  active,
  onEdit,
}: {
  item: MenuItem;
  shop: MenuShop;
  sold: number;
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
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {item.name}
          {!item.is_available && (
            <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-muted">disembunyikan</span>
          )}
        </p>
        <p className="text-sm text-brand-600">{formatPrice(item.price)}</p>
        {isPoItem(item) && <PoLine item={item} shop={shop} sold={sold} />}
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          label={item.is_available ? "Sembunyikan dari menu" : "Tampilkan di menu"}
          disabled={pending}
          onClick={() =>
            startTransition(() => setItemAvailable(item.id, !item.is_available, shop.id))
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
              const result = await deleteMenuItem(item.id, shop.id);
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

/** "PO · dibuka · ambil Jum, 12 Des · 3/20 terjual" */
function PoLine({ item, shop, sold }: { item: MenuItem; shop: MenuShop; sold: number }) {
  // the phase depends on the clock: decided in the browser
  const now = useNowMinutes();
  const phase = now === null ? null : poPhase(item);
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
      <span
        className={clsx(
          "rounded px-1.5 py-0.5 font-semibold",
          phase === "open" ? "bg-brand-100 text-brand-700" : "bg-zinc-100 text-zinc-600",
        )}
      >
        PO{phase && ` · ${PHASE_LABEL[phase]}`}
      </span>
      <span>ambil {formatPoPickup(item.po_pickup_date!, shop)}</span>
      <span className="tabular-nums">
        · {sold}
        {item.po_stock !== null && `/${item.po_stock}`} terjual
      </span>
    </p>
  );
}

function ItemEditor({
  shop,
  item,
  sold,
  onDone,
}: {
  shop: MenuShop;
  item: MenuItem | null;
  sold: number;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(saveMenuItem, {});
  const submit = useSubmitWithoutReset(action);
  const [name, setName] = useState(item?.name ?? "");
  const [available, setAvailable] = useState(item?.is_available ?? true);
  const v = state.values;
  const [menuType, setMenuType] = useState<MenuType>(
    (v?.menu_type as MenuType | undefined) ?? item?.menu_type ?? "regular",
  );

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
      {/* which shop: only used when an admin edits another shop's menu */}
      <input type="hidden" name="shop_id" value={shop.id} />
      <input type="hidden" name="is_available" value={String(available)} />
      <input type="hidden" name="menu_type" value={menuType} />

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis menu">
        {TYPES.map(({ value, label, body, Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={menuType === value}
            onClick={() => setMenuType(value)}
            className={clsx(
              "rounded-xl border p-2.5 text-left text-sm transition",
              menuType === value
                ? "border-brand-500 bg-brand-50"
                : "border-line hover:border-brand-500",
            )}
          >
            <Icon className="mb-1 size-4 text-brand-600" />
            <span className="block font-medium">{label}</span>
            <span className="text-[11px] leading-tight text-muted">{body}</span>
          </button>
        ))}
      </div>

      <ImageUpload
        tenantId={shop.id}
        name={name}
        initialUrl={v?.image_url ?? item?.image_url ?? null}
      />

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
      {/* hidden rather than unmounted, so the PO values are kept when switching back */}
      <div hidden={menuType !== "po"}>
        <PoFields shop={shop} item={item} values={v} sold={sold} />
      </div>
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

function PoFields({
  shop,
  item,
  values,
  sold,
}: {
  shop: MenuShop;
  item: MenuItem | null;
  values: Record<string, string> | undefined;
  sold: number;
}) {
  const input = "input mt-1 text-sm text-ink";
  return (
    <fieldset className="space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3">
      <legend className="px-1 text-sm font-semibold">Pre-order</legend>
      {!shop.paysOnline && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          Pesanan PO dibayar sebelum kamu terima, jadi tokomu perlu QRIS atau rekening bank.{" "}
          <Link href={shop.settingsHref ?? "/dashboard/settings"} className="font-medium underline">
            Atur pembayaran
          </Link>
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-muted">
          Dibuka
          <input
            name="po_opens_at"
            type="datetime-local"
            defaultValue={values?.po_opens_at ?? toLocalInput(item?.po_opens_at ?? null)}
            className={input}
          />
        </label>
        <label className="block text-xs text-muted">
          Ditutup
          <input
            name="po_closes_at"
            type="datetime-local"
            defaultValue={values?.po_closes_at ?? toLocalInput(item?.po_closes_at ?? null)}
            className={input}
          />
        </label>
        <label className="block text-xs text-muted">
          Tanggal ambil
          <input
            name="po_pickup_date"
            type="date"
            min={todayInJakarta()}
            defaultValue={values?.po_pickup_date ?? item?.po_pickup_date ?? ""}
            className={input}
          />
        </label>
        <label className="block text-xs text-muted">
          Stok (porsi)
          <input
            name="po_stock"
            type="number"
            min={Math.max(1, sold)}
            max={MAX_PO_STOCK}
            placeholder="Tanpa batas"
            title={sold > 0 ? `Minimal ${sold}: sudah terjual ${sold} porsi` : undefined}
            defaultValue={values?.po_stock ?? item?.po_stock ?? ""}
            className={input}
          />
        </label>
      </div>
      <p className="text-[11px] text-muted">
        Waktu dalam WIB. Setelah ditutup, pesanan tidak diterima lagi. Mahasiswa mengambil (atau
        menerima antaran) di tanggal ambil pukul {shop.open_time.replace(":", ".")}–
        {shop.close_time.replace(":", ".")}, dan membayar dulu sebelum kamu terima.
      </p>
      {item?.po_closes_at && isPoItem(item) && (
        <p className="text-[11px] text-muted">
          Saat ini: {formatPoMoment(item.po_opens_at!)} – {formatPoMoment(item.po_closes_at)}
        </p>
      )}
    </fieldset>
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

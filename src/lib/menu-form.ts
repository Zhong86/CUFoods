import type { MenuItem, Tenant } from "./types";
import { tenantImagePrefix } from "./storage";
import { todayInJakarta } from "./scheduling";
import { fromLocalInput, poPickupAt } from "./pre-order";

export type MenuItemInput = Pick<
  MenuItem,
  | "name"
  | "description"
  | "price"
  | "image_url"
  | "is_available"
  | "menu_type"
  | "po_opens_at"
  | "po_closes_at"
  | "po_pickup_date"
  | "po_stock"
>;

export const MAX_PRICE = 10_000_000;
export const MAX_PO_STOCK = 5000;

export function parseMenuItem(
  fd: FormData,
  shop: Pick<Tenant, "id" | "open_time">,
): { ok: true; data: MenuItemInput } | { ok: false; error: string } {
  const text = (key: string) => String(fd.get(key) ?? "").trim();
  const name = text("name");
  const description = text("description");
  const price = Number(text("price").replace(/\D/g, ""));
  const imageUrl = text("image_url");
  const isPo = text("menu_type") === "po";

  if (name.length < 2) return { ok: false, error: "Nama menu terlalu pendek." };
  if (name.length > 80) return { ok: false, error: "Nama menu terlalu panjang." };
  if (!Number.isInteger(price) || price < 0 || price > MAX_PRICE) {
    return { ok: false, error: "Masukkan harga yang valid dalam Rupiah." };
  }
  // only accept photos uploaded to this tenant's own storage folder
  if (imageUrl && !imageUrl.startsWith(tenantImagePrefix(shop.id))) {
    return { ok: false, error: "Unggah ulang fotonya." };
  }

  const data: MenuItemInput = {
    name,
    description: description.slice(0, 300) || null,
    price,
    image_url: imageUrl || null,
    is_available: fd.get("is_available") !== "false",
    menu_type: isPo ? "po" : "regular",
    // kept on a regular item too, so switching back to PO starts from the last one
    po_opens_at: fromLocalInput(text("po_opens_at")),
    po_closes_at: fromLocalInput(text("po_closes_at")),
    po_pickup_date: /^\d{4}-\d{2}-\d{2}$/.test(text("po_pickup_date"))
      ? text("po_pickup_date")
      : null,
    po_stock: text("po_stock") === "" ? null : Number.parseInt(text("po_stock"), 10),
  };
  if (data.po_stock !== null && !(data.po_stock >= 1 && data.po_stock <= MAX_PO_STOCK)) {
    if (isPo) return { ok: false, error: `Stok PO harus 1–${MAX_PO_STOCK} porsi, atau kosongkan.` };
    data.po_stock = null;
  }
  if (!isPo) return { ok: true, data };

  if (!data.po_opens_at || !data.po_closes_at) {
    return { ok: false, error: "Isi kapan PO dibuka dan ditutup." };
  }
  if (data.po_opens_at >= data.po_closes_at) {
    return { ok: false, error: "PO harus ditutup setelah dibuka." };
  }
  if (!data.po_pickup_date) return { ok: false, error: "Pilih tanggal ambil PO." };
  if (data.po_pickup_date < todayInJakarta()) {
    return { ok: false, error: "Tanggal ambil PO tidak boleh sebelum hari ini." };
  }
  if (new Date(data.po_closes_at) > poPickupAt(data.po_pickup_date, shop)) {
    return { ok: false, error: "PO harus ditutup sebelum jam buka di tanggal ambil." };
  }
  return { ok: true, data };
}

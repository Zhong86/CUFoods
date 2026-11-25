import type { MenuItem } from "./types";
import { tenantImagePrefix } from "./storage";

export type MenuItemInput = Pick<
  MenuItem,
  "name" | "description" | "price" | "image_url" | "is_available"
>;

export const MAX_PRICE = 10_000_000;

export function parseMenuItem(
  fd: FormData,
  tenantId: string,
): { ok: true; data: MenuItemInput } | { ok: false; error: string } {
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  const price = Number(String(fd.get("price") ?? "").replace(/\D/g, ""));
  const imageUrl = String(fd.get("image_url") ?? "").trim();

  if (name.length < 2) return { ok: false, error: "Nama menu terlalu pendek." };
  if (name.length > 80) return { ok: false, error: "Nama menu terlalu panjang." };
  if (!Number.isInteger(price) || price < 0 || price > MAX_PRICE) {
    return { ok: false, error: "Masukkan harga yang valid dalam Rupiah." };
  }
  // only accept photos uploaded to this tenant's own storage folder
  if (imageUrl && !imageUrl.startsWith(tenantImagePrefix(tenantId))) {
    return { ok: false, error: "Unggah ulang fotonya." };
  }

  return {
    ok: true,
    data: {
      name,
      description: description.slice(0, 300) || null,
      price,
      image_url: imageUrl || null,
      is_available: fd.get("is_available") !== "false",
    },
  };
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import type { FormState } from "@/app/auth/actions";
import { getCurrentUser } from "@/lib/auth";
import { parseMenuItem } from "@/lib/menu-form";
import { translateGuardError } from "@/lib/slot-rules";
import { MENU_BUCKET, storagePathFromUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { getOwnedTenant } from "@/lib/tenants";

async function requireShop() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard/menu");
  if (user.role !== "tenant") redirect("/account");
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) redirect("/dashboard/setup");
  return tenant;
}

async function removeImage(url: string | null) {
  const path = storagePathFromUrl(url);
  if (!path) return;
  const supabase = await createClient();
  // best effort: a leftover file is harmless
  await supabase.storage.from(MENU_BUCKET).remove([path]);
}

export async function saveMenuItem(_prev: FormState, fd: FormData): Promise<FormState> {
  const tenant = await requireShop();
  const values = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = parseMenuItem(fd, tenant);
  if (!parsed.ok) return { values, error: parsed.error };
  // pre-orders are paid before the shop accepts them, so the shop needs an online method
  if (parsed.data.menu_type === "po" && !tenant.qris_image_url && !tenant.bank_account_number) {
    return {
      values,
      error: "Menu PO dibayar online. Tambahkan QRIS atau rekening bank di Pengaturan dulu.",
    };
  }

  const supabase = await createClient();
  const id = String(fd.get("id") ?? "");

  if (id) {
    const { data: existing } = await supabase
      .from("menu_items")
      .select("image_url")
      .eq("id", id)
      .eq("tenant_id", tenant.id)
      .maybeSingle();
    if (!existing) return { values, error: "Menu ini sudah tidak ada." };

    const { error } = await supabase
      .from("menu_items")
      .update(parsed.data)
      .eq("id", id)
      .eq("tenant_id", tenant.id);
    if (error) return { values, error: translateGuardError(error.message) };
    if (existing.image_url !== parsed.data.image_url) await removeImage(existing.image_url);
  } else {
    const { error } = await supabase
      .from("menu_items")
      .insert({ ...parsed.data, tenant_id: tenant.id });
    if (error) return { values, error: error.message };
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard/menu");
  return { message: id ? "Menu diperbarui." : "Menu ditambahkan." };
}

export async function setItemAvailable(itemId: string, available: boolean) {
  const tenant = await requireShop();
  const supabase = await createClient();
  await supabase
    .from("menu_items")
    .update({ is_available: available })
    .eq("id", itemId)
    .eq("tenant_id", tenant.id);
  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard/menu");
}

export async function deleteMenuItem(itemId: string): Promise<{ error?: string }> {
  const tenant = await requireShop();
  const supabase = await createClient();
  const { data: deleted, error } = await supabase
    .from("menu_items")
    .delete()
    .eq("id", itemId)
    .eq("tenant_id", tenant.id)
    .select("image_url")
    .maybeSingle();

  // past orders keep the item's name and price, so ordered items can be deleted too
  if (error) return { error: error.message };
  await removeImage(deleted?.image_url ?? null);
  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard/menu");
  return {};
}

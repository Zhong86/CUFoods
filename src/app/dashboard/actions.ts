"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import type { FormState } from "@/app/auth/actions";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOwnedTenant } from "@/lib/tenants";
import { parsePayment, parseShopProfile, parseShopSettings } from "@/lib/tenant-form";
import { formatSlot } from "@/lib/scheduling";
import { translateGuardError } from "@/lib/slot-rules";
import { MENU_BUCKET, storagePathFromUrl } from "@/lib/storage";

// 23505 = unique violation; the constraint name says which field clashed
function uniqueError(error: { code: string; message: string }) {
  if (error.code !== "23505") return error.message;
  return error.message.includes("tenants_name_unique")
    ? "Nama toko ini sudah dipakai. Pilih nama lain."
    : "Link toko ini sudah dipakai. Pilih link lain.";
}

async function requireTenantUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/dashboard");
  if (user.role !== "tenant") redirect("/account");
  return user;
}

function formValues(fd: FormData) {
  return Object.fromEntries(
    [...fd.entries()]
      .filter(([k, v]) => !k.startsWith("$") && typeof v === "string")
      .map(([k, v]) => [k, String(v)]),
  );
}

export async function createShop(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const values = formValues(fd);
  if (await getOwnedTenant(user.id)) redirect("/dashboard");

  const profile = parseShopProfile(fd);
  if (!profile.ok) return { values, error: profile.error };
  const settings = parseShopSettings(fd);
  if (!settings.ok) return { values, error: settings.error };
  const payment = parsePayment(fd, null);
  if (!payment.ok) return { values, error: payment.error };
  const { qrisFile, ...pay } = payment.data;

  const supabase = await createClient();
  // the QRIS image can only be stored once the shop (its folder) exists: until then the
  // shop is saved taking cash, so it always has a way to be paid
  const { data: shop, error } = await supabase
    .from("tenants")
    .insert({
      ...profile.data,
      ...settings.data,
      ...pay,
      accepts_cash: pay.accepts_cash || qrisFile !== null,
      owner_id: user.id,
    })
    .select("id")
    .single<{ id: string }>();
  if (error) return { values, error: uniqueError(error) };

  if (qrisFile) {
    const ext =
      qrisFile.type === "image/webp" ? "webp" : qrisFile.type === "image/png" ? "png" : "jpg";
    const path = `${shop.id}/${crypto.randomUUID()}.${ext}`;
    const upload = await supabase.storage
      .from(MENU_BUCKET)
      .upload(path, qrisFile, { contentType: qrisFile.type, cacheControl: "31536000" });
    const saved =
      !upload.error &&
      !(
        await supabase
          .from("tenants")
          .update({
            qris_image_url: supabase.storage.from(MENU_BUCKET).getPublicUrl(path).data.publicUrl,
            accepts_cash: pay.accepts_cash,
          })
          .eq("id", shop.id)
      ).error;
    if (!saved) {
      // start over rather than leave a shop that takes cash against the owner's choice
      await supabase.storage.from(MENU_BUCKET).remove([path]);
      await supabase.from("tenants").delete().eq("id", shop.id);
      return { values, error: "Gambar QRIS gagal disimpan. Coba unggah ulang." };
    }
  }

  revalidatePath("/dashboard", "layout");
  redirect("/dashboard?created=1");
}

export async function updateShopProfile(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const values = formValues(fd);
  const profile = parseShopProfile(fd);
  if (!profile.ok) return { values, error: profile.error };

  const supabase = await createClient();
  const save = (data: Partial<typeof profile.data>) =>
    supabase.from("tenants").update(data).eq("owner_id", user.id);
  let { error } = await save(profile.data);
  // database without the reviews/contact migration yet: save everything but the WhatsApp
  if (error?.code === "PGRST204" && error.message.includes("contact_phone")) {
    ({ error } = await save({ ...profile.data, contact_phone: undefined }));
  }
  if (error) return { values, error: uniqueError(error) };

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard", "layout");
  return { values: { ...values, slug: profile.data.slug }, message: "Detail toko disimpan." };
}

export async function updateShopSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const settings = parseShopSettings(fd);
  if (!settings.ok) return { error: settings.error };

  const supabase = await createClient();
  const { error } = await supabase.from("tenants").update(settings.data).eq("owner_id", user.id);
  if (error) return { error: translateGuardError(error.message) };

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard", "layout");
  return { message: "Pengaturan disimpan." };
}

/** Open/close the shop for orders without waiting on an admin. */
export async function setShopOpen(isActive: boolean) {
  const user = await requireTenantUser();
  const supabase = await createClient();
  await supabase.from("tenants").update({ is_active: isActive }).eq("owner_id", user.id);
  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard", "layout");
}

/**
 * Set one slot's own quota (repeats daily), or `null` to go back to the shop default.
 * The database refuses a limit below the orders already booked for an upcoming slot.
 */
export async function setSlotQuota(
  minutes: number,
  quota: number | null,
): Promise<{ error?: string }> {
  const user = await requireTenantUser();
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) return { error: "Toko tidak ditemukan." };
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 24 * 60) {
    return { error: "Slot tidak valid." };
  }
  if (quota !== null && !(Number.isInteger(quota) && quota >= 0 && quota <= 500)) {
    return { error: "Batas slot harus 0–500." };
  }

  const slotTime = `${formatSlot(minutes).replace(".", ":")}:00`;
  const supabase = await createClient();
  const { error } =
    quota === null
      ? await supabase.from("slot_quotas").delete().eq("tenant_id", tenant.id).eq("slot_time", slotTime)
      : await supabase
          .from("slot_quotas")
          .upsert({ tenant_id: tenant.id, slot_time: slotTime, quota });
  if (error) return { error: translateGuardError(error.message) };

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard/settings");
  return {};
}

/** Save the shop's QRIS image and bank account; empty fields remove them. */
export async function savePayment(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const tenant = await getOwnedTenant(user.id);
  if (!tenant) return { error: "Toko tidak ditemukan." };
  const values = formValues(fd);

  const payment = parsePayment(fd, tenant.id);
  if (!payment.ok) return { values, error: payment.error };
  // no file here: in settings the QRIS is uploaded straight to the shop's folder
  const { accepts_cash, qris_image_url, bank_name, bank_account_number, bank_account_holder } =
    payment.data;
  const pay = { accepts_cash, qris_image_url, bank_name, bank_account_number, bank_account_holder };
  const online = Boolean(pay.qris_image_url || pay.bank_account_number);

  const supabase = await createClient();
  // pre-orders are paid online only: keep a way to do that while the shop sells them
  if (!online) {
    const { count } = await supabase
      .from("menu_items")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenant.id)
      .eq("menu_type", "po");
    if (count) {
      return {
        values,
        error:
          "Menu pre-order hanya bisa dibayar online. Tetap aktifkan QRIS atau transfer, atau ubah menu PO-mu dulu.",
      };
    }
  }

  const { error } = await supabase.from("tenants").update(pay).eq("id", tenant.id);
  if (error) return { values, error: error.message };

  // drop the replaced image (best effort)
  const oldPath = storagePathFromUrl(tenant.qris_image_url);
  if (oldPath && tenant.qris_image_url !== pay.qris_image_url) {
    await supabase.storage.from(MENU_BUCKET).remove([oldPath]);
  }

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard", "layout");
  return {
    values,
    message: online
      ? "Pembayaran disimpan. Mahasiswa bisa bayar online dan mengunggah bukti."
      : "Pembayaran disimpan. Mahasiswa bayar tunai.",
  };
}

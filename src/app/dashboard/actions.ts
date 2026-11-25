"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import type { FormState } from "@/app/auth/actions";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getOwnedTenant } from "@/lib/tenants";
import { parseShopProfile, parseShopSettings } from "@/lib/tenant-form";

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
    [...fd.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]),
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

  const supabase = await createClient();
  const { error } = await supabase
    .from("tenants")
    .insert({ ...profile.data, ...settings.data, owner_id: user.id });
  if (error) return { values, error: uniqueError(error) };

  revalidatePath("/dashboard");
  redirect("/dashboard?created=1");
}

export async function updateShopProfile(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const values = formValues(fd);
  const profile = parseShopProfile(fd);
  if (!profile.ok) return { values, error: profile.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("tenants")
    .update(profile.data)
    .eq("owner_id", user.id);
  if (error) return { values, error: uniqueError(error) };

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard");
  return { values: { ...values, slug: profile.data.slug }, message: "Detail toko disimpan." };
}

export async function updateShopSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireTenantUser();
  const settings = parseShopSettings(fd);
  if (!settings.ok) return { error: settings.error };

  const supabase = await createClient();
  const { error } = await supabase
    .from("tenants")
    .update(settings.data)
    .eq("owner_id", user.id);
  if (error) return { error: error.message };

  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard");
  return { message: "Pengaturan disimpan." };
}

/** Open/close the shop for orders without waiting on an admin. */
export async function setShopOpen(isActive: boolean) {
  const user = await requireTenantUser();
  const supabase = await createClient();
  await supabase.from("tenants").update({ is_active: isActive }).eq("owner_id", user.id);
  updateTag(CATALOG_TAG);
  revalidatePath("/dashboard");
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function setTenantApproval(tenantId: string, approved: boolean) {
  const user = await getCurrentUser();
  if (user?.role !== "admin") redirect("/");

  const supabase = await createClient();
  // set_tenant_approval re-checks the admin role in the database
  const { error } = await supabase.rpc("set_tenant_approval", {
    p_tenant_id: tenantId,
    p_approved: approved,
  });
  if (error) throw new Error(error.message);

  updateTag(CATALOG_TAG);
  revalidatePath("/admin");
}

/**
 * Delete a shop with everything in it: orders (items, reviews, payments), menu, slot
 * limits, carts, and its uploaded files. The owner's account stays. Can't be undone.
 */
export async function deleteTenant(tenantId: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (user?.role !== "admin") redirect("/");

  const supabase = await createClient();
  // admin_delete_tenant re-checks the admin role and returns the files left behind
  const { data, error } = await supabase.rpc("admin_delete_tenant", { p_tenant_id: tenantId });
  if (error) {
    return {
      error: error.message.includes("Could not find the function")
        ? "Hapus toko belum aktif di database. Jalankan migrasi terbaru dulu."
        : "Gagal menghapus toko. Coba lagi.",
    };
  }

  await removeFiles(supabase, (data ?? []) as { bucket: string; path: string }[]);

  updateTag(CATALOG_TAG);
  revalidatePath("/admin");
  revalidatePath("/admin/monitoring");
  return {};
}

/** Remove uploaded files a delete returned (best effort: a leftover file is harmless). */
async function removeFiles(
  supabase: Awaited<ReturnType<typeof createClient>>,
  files: { bucket: string; path: string }[],
) {
  for (const bucket of new Set(files.map((f) => f.bucket))) {
    const paths = files.filter((f) => f.bucket === bucket).map((f) => f.path);
    await supabase.storage.from(bucket).remove(paths);
  }
}

/**
 * Delete an account with everything it made: its orders, its shop (with that shop's
 * orders, menu and files), reviews, cart and sign-in. Admin accounts can't be deleted.
 * Can't be undone.
 */
export async function deleteAccount(userId: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (user?.role !== "admin") redirect("/");

  const supabase = await createClient();
  // admin_delete_account re-checks the admin role and returns the files left behind
  const { data, error } = await supabase.rpc("admin_delete_account", { p_user_id: userId });
  if (error) {
    return {
      error: error.message.includes("Admin accounts")
        ? "Akun admin tidak bisa dihapus di sini."
        : error.message.includes("own account")
          ? "Kamu tidak bisa menghapus akunmu sendiri."
          : "Gagal menghapus akun. Coba lagi.",
    };
  }
  await removeFiles(supabase, (data ?? []) as { bucket: string; path: string }[]);

  updateTag(CATALOG_TAG);
  revalidatePath("/admin");
  revalidatePath("/admin/monitoring");
  return {};
}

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

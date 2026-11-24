// Data access layer for the signed-in user. Server-only: reads the auth cookie,
// so components calling it must sit inside <Suspense>.
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "./types";
import { createClient } from "./supabase/server";
import { isSupabaseConfigured } from "./supabase/config";

export interface CurrentUser {
  id: string;
  email: string;
  role: Role;
  fullName: string | null;
  phone: string | null;
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // read the request even when unconfigured, so pages using this never prerender a guest view
  await cookies();
  if (!isSupabaseConfigured) return null;

  const supabase = await createClient();
  // getUser() validates the token with Supabase rather than trusting the cookie.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, phone")
    .eq("id", user.id)
    .single();

  return {
    id: user.id,
    email: user.email ?? "",
    role: (profile?.role as Role | undefined) ?? "student",
    fullName: profile?.full_name ?? null,
    phone: profile?.phone ?? null,
  };
});

export async function requireUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireRole(roles: Role[], returnTo: string): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  if (!roles.includes(user.role)) redirect("/account");
  return user;
}

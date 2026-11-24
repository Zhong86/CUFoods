"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/redirects";

export interface FormState {
  error?: string;
  message?: string;
  // echoed back so inputs keep their values after an error
  values?: Record<string, string>;
}

const NOT_CONFIGURED: FormState = {
  error: "Supabase isn't connected yet. Add your keys to .env.local and restart the dev server.",
};

const MIN_PASSWORD = 8;

function field(formData: FormData, name: string) {
  return String(formData.get(name) ?? "").trim();
}

async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL;
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return NOT_CONFIGURED;
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  const values = { email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return {
      values,
      error:
        error.code === "email_not_confirmed"
          ? "Please confirm your email first. Check your inbox for the link."
          : "Wrong email or password.",
    };
  }

  revalidatePath("/", "layout");
  redirect(safeNext(field(formData, "next")));
}

export async function signup(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return NOT_CONFIGURED;
  const fullName = field(formData, "full_name");
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  const role = field(formData, "role") === "tenant" ? "tenant" : "student";
  const values = { full_name: fullName, email, role };

  if (!fullName) return { values, error: "Please enter your name." };
  if (password.length < MIN_PASSWORD) {
    return { values, error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }

  const next = role === "tenant" ? "/dashboard" : "/";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role },
      emailRedirectTo: `${await siteUrl()}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { values, error: error.message };

  // Email confirmation turned off in Supabase: the user is signed in right away.
  if (data.session) {
    revalidatePath("/", "layout");
    redirect(next);
  }

  return {
    message: `We sent a confirmation link to ${email}. Open it to activate your account.`,
  };
}

export async function logout() {
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/");
}

export async function requestPasswordReset(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!isSupabaseConfigured) return NOT_CONFIGURED;
  const email = field(formData, "email");
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/account/reset-password`,
  });
  // Same answer whether or not the account exists, so emails can't be probed.
  return { message: `If ${email} has an account, a reset link is on its way.` };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) {
    return { error: "Your reset link has expired. Request a new one." };
  }
  const password = String(formData.get("password") ?? "");
  if (password.length < MIN_PASSWORD) {
    return { error: `Password must be at least ${MIN_PASSWORD} characters.` };
  }
  if (password !== String(formData.get("confirm") ?? "")) {
    return { error: "Passwords don't match." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: error.message };
  redirect("/account?password=updated");
}

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");

  const fullName = field(formData, "full_name");
  const phone = field(formData, "phone");
  const values = { full_name: fullName, phone };
  if (!fullName) return { values, error: "Name can't be empty." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName, phone: phone || null })
    .eq("id", user.id);
  if (error) return { values, error: error.message };

  revalidatePath("/", "layout");
  return { values, message: "Saved." };
}

"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getCurrentUser } from "@/lib/auth";
import { safeNext } from "@/lib/redirects";
import { clientIp, hitAll, tooManyMessage } from "@/lib/rate-limit";

export interface FormState {
  error?: string;
  message?: string;
  // echoed back so inputs keep their values after an error
  values?: Record<string, string>;
  /** an account still waiting for its confirmation link: offer to send it again */
  unconfirmed?: { email: string; next: string };
}

const NOT_CONFIGURED: FormState = {
  error: "Supabase belum terhubung. Isi kunci di .env lalu jalankan ulang server.",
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

  // slows down password guessing: per account and per address
  const ip = await clientIp();
  const wait = hitAll([
    { key: `login:${email.toLowerCase()}`, limit: 5, windowSeconds: 15 * 60 },
    { key: `login-ip:${ip}`, limit: 20, windowSeconds: 15 * 60 },
  ]);
  if (wait) return { values, error: tooManyMessage(wait) };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") {
    return {
      values,
      error: "Konfirmasi emailmu dulu. Cek kotak masuk (dan folder spam) untuk link-nya.",
      unconfirmed: { email, next: safeNext(field(formData, "next")) },
    };
  }
  if (error) return { values, error: "Email atau kata sandi salah." };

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

  if (!fullName) return { values, error: "Isi namamu." };
  if (password.length < MIN_PASSWORD) {
    return { values, error: `Kata sandi minimal ${MIN_PASSWORD} karakter.` };
  }

  const wait = hitAll([{ key: `signup-ip:${await clientIp()}`, limit: 5, windowSeconds: 60 * 60 }]);
  if (wait) return { values, error: tooManyMessage(wait) };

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
    message: `Kami mengirim link konfirmasi ke ${email}. Buka link itu untuk mengaktifkan akunmu.`,
    unconfirmed: { email, next },
  };
}

/** Send the sign-up confirmation link again (lost, expired, or in spam). */
export async function resendConfirmation(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return NOT_CONFIGURED;
  const email = field(formData, "email");
  const next = safeNext(field(formData, "next"));
  if (!email) return { error: "Email tidak ditemukan. Daftar lagi." };

  const wait = hitAll([
    { key: `resend:${email.toLowerCase()}`, limit: 3, windowSeconds: 60 * 60 },
    { key: `resend-ip:${await clientIp()}`, limit: 10, windowSeconds: 60 * 60 },
  ]);
  if (wait) return { error: tooManyMessage(wait) };

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo: `${await siteUrl()}/auth/confirm?next=${encodeURIComponent(next)}` },
  });
  if (error) {
    return {
      error:
        error.code === "over_email_send_rate_limit"
          ? "Tunggu sebentar sebelum meminta link lagi."
          : "Gagal mengirim ulang. Coba lagi nanti.",
    };
  }
  return { message: `Link baru dikirim ke ${email}.` };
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
  // each request sends an email: keep it from being used to flood someone's inbox
  const wait = hitAll([
    { key: `reset:${email.toLowerCase()}`, limit: 3, windowSeconds: 15 * 60 },
    { key: `reset-ip:${await clientIp()}`, limit: 10, windowSeconds: 60 * 60 },
  ]);
  if (wait) return { error: tooManyMessage(wait) };

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/confirm?next=/account/reset-password`,
  });
  // Same answer whether or not the account exists, so emails can't be probed.
  return { message: `Jika ${email} terdaftar, link atur ulang sedang dikirim.` };
}

export async function updatePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await getCurrentUser())) {
    return { error: "Link atur ulang sudah kedaluwarsa. Minta link baru." };
  }
  const password = String(formData.get("password") ?? "");
  if (password.length < MIN_PASSWORD) {
    return { error: `Kata sandi minimal ${MIN_PASSWORD} karakter.` };
  }
  if (password !== String(formData.get("confirm") ?? "")) {
    return { error: "Kata sandi tidak sama." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return {
      error:
        error.code === "same_password"
          ? "Kata sandi baru harus berbeda dari yang lama."
          : error.code === "weak_password"
            ? "Kata sandi terlalu lemah. Pakai campuran huruf dan angka."
            : "Gagal menyimpan kata sandi. Coba lagi.",
    };
  }
  redirect("/account?password=updated");
}

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/account");

  const fullName = field(formData, "full_name");
  const phone = field(formData, "phone");
  const waNotify = formData.get("wa_notify") !== "false";
  const values = { full_name: fullName, phone };
  if (!fullName) return { values, error: "Nama tidak boleh kosong." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: fullName, phone: phone || null, wa_notify: waNotify })
    .eq("id", user.id);
  if (error) return { values, error: error.message };

  revalidatePath("/", "layout");
  return { values, message: "Tersimpan." };
}

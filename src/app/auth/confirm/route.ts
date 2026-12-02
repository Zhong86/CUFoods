import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/redirects";

// Landing point for links in Supabase emails (sign-up confirmation, password reset).
// Handles both the default PKCE `?code=` link and the `?token_hash=` email template.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  // a dead password-reset link goes back to asking for a new one
  const failed = next.startsWith("/account/reset-password") ? "/forgot-password?error=link" : "/login?error=link";
  return NextResponse.redirect(new URL(ok ? next : failed, request.url));
}

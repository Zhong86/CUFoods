import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const TENANT_PATHS = /^\/(dashboard|account|auth)(\/|$)/;

// Refreshes the Supabase auth cookie on every request, and keeps tenants inside the tenant area.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Tenants only use the tenant area. The role saved at sign-up is enough for routing
  // (no DB query per request); the database still enforces every permission.
  if (user?.user_metadata?.role === "tenant" && !TENANT_PATHS.test(request.nextUrl.pathname)) {
    const redirect = NextResponse.redirect(new URL("/dashboard", request.url));
    // keep any refreshed auth cookies
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }

  return response;
}

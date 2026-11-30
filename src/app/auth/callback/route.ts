import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parseSafeHostFromUrl, sanitizeInternalRedirectPath } from "@/lib/security/redirects";

function redirectNoStore(target: string): NextResponse {
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  response.headers.set("Pragma", "no-cache");
  return response;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const safeNext = sanitizeInternalRedirectPath(searchParams.get("next"), "/overview");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const forwardedHost = request.headers.get("x-forwarded-host")?.toLowerCase();
      const isLocalEnv = process.env.NODE_ENV === "development";
      const allowedHost =
        parseSafeHostFromUrl(process.env.NEXT_PUBLIC_APP_URL) ||
        new URL(origin).host.toLowerCase();

      if (isLocalEnv) {
        return redirectNoStore(`${origin}${safeNext}`);
      } else if (forwardedHost && forwardedHost === allowedHost) {
        return redirectNoStore(`https://${forwardedHost}${safeNext}`);
      } else {
        return redirectNoStore(`${origin}${safeNext}`);
      }
    }
  }

  // If there's an error or no code, return user to login with error parameter
  return redirectNoStore(`${origin}/login?error=auth_callback_failed`);
}

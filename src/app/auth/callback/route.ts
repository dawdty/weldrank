import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/components/auth/validation";
import { captureLocation } from "@/app/auth/location";

/**
 * Email-confirmation landing. Supports both the PKCE `?code=` flow (default
 * `{{ .ConfirmationURL }}` template) and `?token_hash=&type=` templates.
 */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const next = safeNext(url.searchParams.get("next"));
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const fail = (reason: string) => {
    const to = new URL("/login", url.origin);
    to.searchParams.set("error", reason);
    if (next !== "/") to.searchParams.set("next", next);
    return NextResponse.redirect(to);
  };

  if (url.searchParams.get("error_description") || url.searchParams.get("error")) {
    return fail("link_expired");
  }

  const supabase = await createClient();
  let userId: string | null = null;

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return fail("link_invalid");
    userId = data.user?.id ?? null;
  } else if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) return fail("link_invalid");
    userId = data.user?.id ?? null;
  } else {
    return fail("link_invalid");
  }

  if (userId) {
    // Awaited (not after()) so claimed anonymous votes are visible on the next page.
    const result = await captureLocation(userId, request.headers);
    if (result.status === "error") console.error("[location]", result.message);
  }

  return NextResponse.redirect(new URL(next, url.origin));
}

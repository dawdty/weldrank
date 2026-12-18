import "server-only";
import { NextResponse } from "next/server";
import type { PostgrestError, SupabaseClient, User } from "@supabase/supabase-js";
import type { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/**
 * Shared front half of every /api/admin/* route:
 *  - same-origin JSON POST only (cheap CSRF guard on top of SameSite cookies),
 *  - caller verified with getUser() (never getSession),
 *  - body validated with zod.
 * Returns the USER's Supabase client: the admin RPCs must run with the caller's JWT so
 * auth.uid() and the `aal` claim come from their session. Admin membership + AAL2 are
 * enforced by the RPCs themselves (admin_guard()), not here.
 */
export async function readAdminRequest<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<
  | { ok: true; user: User; supabase: SupabaseClient; body: z.infer<T> }
  | { ok: false; response: NextResponse }
> {
  const origin = request.headers.get("origin");
  if (origin) {
    let sameOrigin = false;
    try {
      const host = new URL(origin).host;
      const allowed = [new URL(request.url).host, request.headers.get("host"), request.headers.get("x-forwarded-host")];
      sameOrigin = allowed.includes(host);
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin) return { ok: false, response: json({ error: "forbidden" }, 403) };
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return { ok: false, response: json({ error: "invalid_body" }, 415) };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: json({ error: "unauthorized" }, 401) };

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return { ok: false, response: json({ error: "invalid_json" }, 400) };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) return { ok: false, response: json({ error: "invalid_body" }, 400) };

  return { ok: true, user, supabase, body: parsed.data };
}

/** Maps errors raised by the admin_* RPCs (see the admin migration) to HTTP responses. */
export function rpcErrorResponse(error: PostgrestError, context: string) {
  switch (error.message) {
    case "forbidden":
      return json({ error: "forbidden" }, 403);
    case "mfa_required":
      return json({ error: "mfa_required" }, 401);
    case "cannot_ban_admin":
      return json({ error: "cannot_ban_admin" }, 400);
    case "not_found":
      return json({ error: "not_found" }, 404);
    case "invalid_reason":
    case "invalid_until":
      return json({ error: error.message }, 400);
  }
  if (error.code === "22P02") return json({ error: "invalid_body" }, 400);
  // PostgREST: function not executable by this role (e.g. anon) → treat as forbidden.
  if (error.code === "42501") return json({ error: "forbidden" }, 403);
  console.error(`[api/admin] ${context} failed`, error.code, error.message);
  return json({ error: "server_error" }, 500);
}

/** Optional free-text reason: trimmed, blank → null, max 500 (the DB enforces it too). */
export const REASON_MAX = 500;

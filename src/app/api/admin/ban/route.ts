import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { REASON_MAX, json, readAdminRequest, rpcErrorResponse } from "../_lib/admin-route";

const DURATIONS = {
  "1d": 24,
  "7d": 24 * 7,
  "30d": 24 * 30,
  permanent: null,
} as const satisfies Record<string, number | null>;

/** GoTrue ban_duration for a permanent ban (~100 years). */
const PERMANENT_AUTH_BAN = "876000h";

const bodySchema = z.object({
  userId: z.uuid(),
  duration: z.enum(["1d", "7d", "30d", "permanent"]),
  reason: z
    .string()
    .trim()
    .max(REASON_MAX)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});

/**
 * POST /api/admin/ban  { userId, duration: "1d"|"7d"|"30d"|"permanent", reason? }
 * → 200 { ok, banned_until, auth_ban: "applied"|"failed" } | 400 (cannot_ban_admin) | 401 | 403 | 404 | 500
 *
 * The DB ban (admin_ban_user, run with the caller's JWT) is the source of truth. Afterwards
 * the Auth admin API (service role) blocks sign-in for the same period; if that call fails
 * the ban still holds in the DB, and the response says so.
 */
export async function POST(request: Request) {
  const req = await readAdminRequest(request, bodySchema);
  if (!req.ok) return req.response;
  const { supabase, body } = req;

  const hours = DURATIONS[body.duration];
  const until = hours === null ? null : new Date(Date.now() + hours * 3_600_000).toISOString();

  const { error } = await supabase.rpc("admin_ban_user", {
    p_user: body.userId,
    p_reason: body.reason,
    p_until: until,
  });
  if (error) return rpcErrorResponse(error, "admin_ban_user");

  const { error: authError } = await createAdminClient().auth.admin.updateUserById(body.userId, {
    ban_duration: hours === null ? PERMANENT_AUTH_BAN : `${hours}h`,
  });
  if (authError) console.error("[api/admin/ban] auth ban failed", body.userId, authError.message);

  return json({ ok: true, banned_until: until, auth_ban: authError ? "failed" : "applied" });
}

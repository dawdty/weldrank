import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { json, readAdminRequest, rpcErrorResponse } from "../_lib/admin-route";

const bodySchema = z.object({ userId: z.uuid() });

/**
 * POST /api/admin/unban  { userId }
 * → 200 { ok, auth_unban: "applied"|"failed" } | 400 | 401 | 403 | 404 | 500
 */
export async function POST(request: Request) {
  const req = await readAdminRequest(request, bodySchema);
  if (!req.ok) return req.response;
  const { supabase, body } = req;

  const { error } = await supabase.rpc("admin_unban_user", { p_user: body.userId });
  if (error) return rpcErrorResponse(error, "admin_unban_user");

  const { error: authError } = await createAdminClient().auth.admin.updateUserById(body.userId, {
    ban_duration: "none",
  });
  if (authError) console.error("[api/admin/unban] auth unban failed", body.userId, authError.message);

  return json({ ok: true, auth_unban: authError ? "failed" : "applied" });
}

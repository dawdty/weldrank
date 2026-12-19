import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { WELD_BUCKET } from "@/lib/types";
import { REASON_MAX, json, readAdminRequest, rpcErrorResponse } from "../_lib/admin-route";

const bodySchema = z.object({
  type: z.enum(["weld", "comment", "forum_thread", "forum_post", "badge"]),
  id: z.uuid(),
  reason: z
    .string()
    .trim()
    .max(REASON_MAX)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null)),
});

const RPC = {
  weld: { fn: "admin_delete_weld", arg: "p_weld" },
  comment: { fn: "admin_delete_comment", arg: "p_comment" },
  forum_thread: { fn: "admin_delete_forum_thread", arg: "p_thread" },
  forum_post: { fn: "admin_delete_forum_post", arg: "p_post" },
  badge: { fn: "admin_delete_badge", arg: "p_badge" },
} as const;

/**
 * POST /api/admin/delete  { type, id, reason? }
 * → 200 { ok: true, storage_removed? } | 400 | 401 (unauthorized | mfa_required) | 403 | 404 | 500
 */
export async function POST(request: Request) {
  const req = await readAdminRequest(request, bodySchema);
  if (!req.ok) return req.response;
  const { supabase, body } = req;
  const { fn, arg } = RPC[body.type];

  // User's client: admin_guard() reads auth.uid() + aal from this caller's JWT.
  const { data, error } = await supabase.rpc(fn, { [arg]: body.id, p_reason: body.reason });
  if (error) return rpcErrorResponse(error, fn);

  if (body.type !== "weld") return json({ ok: true });

  // The row is gone; remove the image with the service role (users have no storage writes).
  const imagePath = typeof data === "string" ? data : null;
  let storageRemoved = false;
  if (imagePath) {
    const { error: removeError } = await createAdminClient().storage.from(WELD_BUCKET).remove([imagePath]);
    if (removeError) console.error("[api/admin/delete] storage remove failed", imagePath, removeError.message);
    else storageRemoved = true;
  }
  return json({ ok: true, storage_removed: storageRemoved });
}

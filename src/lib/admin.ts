import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * The signed-in user if they are an admin (verified with getUser(), then public.is_admin()
 * evaluated in the DB with their JWT), else null. For rendering admin UI only: the admin RPCs
 * re-check membership and AAL2 themselves, so this is never the security boundary.
 */
export const getAdminViewer = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase.rpc("is_admin");
  if (error) {
    console.error("[admin] is_admin failed", error.message);
    return null;
  }
  return data === true ? { user, supabase } : null;
});

/** Whether `userId` is an admin (for public "Admin" badges). Service role; never throws. */
export const isAdminUser = cache(async (userId: string) => {
  const { data, error } = await createAdminClient().rpc("is_admin", { p_uid: userId });
  if (error) {
    console.error("[admin] is_admin(p_uid) failed", error.message);
    return false;
  }
  return data === true;
});

/**
 * Whether `userId` has an active ban. Service role. Throws on DB errors so callers can
 * fail closed (an upload must not slip through because the check couldn't run).
 */
export async function isUserBanned(userId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().rpc("is_banned", { p_uid: userId });
  if (error) throw new Error(`is_banned failed: ${error.message}`);
  return data === true;
}

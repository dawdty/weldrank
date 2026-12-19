import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminAction = {
  id: number;
  admin_id: string;
  action:
    | "delete_weld"
    | "delete_comment"
    | "delete_forum_thread"
    | "delete_forum_post"
    | "ban_user"
    | "unban_user";
  target_type: "weld" | "comment" | "forum_thread" | "forum_post" | "user";
  target_id: string;
  target_user_id: string | null;
  reason: string | null;
  details: Record<string, unknown>;
  created_at: string;
};

export type ActiveBan = {
  user_id: string;
  username: string;
  banned_at: string;
  banned_until: string | null;
  ban_reason: string | null;
  banned_by: string | null;
  banned_by_username: string | null;
};

export const AUDIT_LIMIT = 100;

/**
 * Loads the /admin dashboard with the ADMIN'S OWN client (RLS + admin_guard apply):
 * an AAL1 session gets { mfaRequired: true } and no data.
 */
export async function getAdminDashboard(supabase: SupabaseClient) {
  const bans = await supabase.rpc("admin_list_bans");
  if (bans.error) {
    if (bans.error.message === "mfa_required") return { mfaRequired: true as const };
    throw new Error(`admin_list_bans failed: ${bans.error.message}`);
  }

  const { data: actions, error } = await supabase
    .from("admin_actions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(AUDIT_LIMIT)
    .returns<AdminAction[]>();
  if (error) throw new Error(`Failed to load audit log: ${error.message}`);

  const bansList = (bans.data ?? []) as ActiveBan[];
  const ids = new Set<string>();
  for (const a of actions ?? []) {
    ids.add(a.admin_id);
    if (a.target_user_id) ids.add(a.target_user_id);
  }
  for (const b of bansList) {
    ids.add(b.user_id);
    if (b.banned_by) ids.add(b.banned_by);
  }
  const usernames = new Map<string, string>();
  /** Weldrank score (sum of weld scores) by user id, shown next to every handle. */
  const scores = new Map<string, number>();
  if (ids.size > 0) {
    const { data: profiles } = await supabase
      .from("public_profiles")
      .select("id, username, weekly_score")
      .in("id", [...ids])
      .returns<{ id: string; username: string; weekly_score: number }[]>();
    for (const p of profiles ?? []) {
      usernames.set(p.id, p.username);
      scores.set(p.id, p.weekly_score);
    }
  }

  return {
    mfaRequired: false as const,
    bans: bansList,
    actions: actions ?? [],
    usernames,
    scores,
  };
}

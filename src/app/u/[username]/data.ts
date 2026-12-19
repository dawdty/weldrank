import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { USERNAME_RE } from "@/components/auth/validation";
import type { CommentWithMeta, Profile, WeldWithMeta } from "@/lib/types";
import type { WeeklyBadge } from "@/components/profile/badges";

export const WELDS_LIMIT = 60;
export const COMMENTS_LIMIT = 50;

/** Profile by username (case-insensitive; citext). Deduped across metadata + page. */
export const getProfileByUsername = cache(async (raw: string): Promise<Profile | null> => {
  let username: string;
  try {
    username = decodeURIComponent(raw).trim().replace(/^@/, "").toLowerCase();
  } catch {
    return null;
  }
  if (!USERNAME_RE.test(username)) return null;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("public_profiles")
    .select("id, username, created_at, vote_count, location_city, location_region, location_country, location_updated_at, avatar_path, is_banned, user_score, weekly_score")
    .eq("username", username)
    .maybeSingle<Profile>();
  if (error) throw new Error(`Failed to load profile: ${error.message}`);
  return data;
});

export async function getUserWelds(userId: string) {
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("weld_feed")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("score", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(WELDS_LIMIT)
    .returns<WeldWithMeta[]>();
  if (error) throw new Error(`Failed to load welds: ${error.message}`);
  const welds = data ?? [];
  return { welds, total: count ?? welds.length, bestScore: welds[0]?.score ?? null };
}

export async function getUserComments(userId: string) {
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("comment_feed")
    .select("*", { count: "exact" })
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(COMMENTS_LIMIT)
    .returns<CommentWithMeta[]>();
  if (error) throw new Error(`Failed to load comments: ${error.message}`);
  const comments = data ?? [];
  return { comments, total: count ?? comments.length };
}

/** Weekly badges, newest week first; top-welder before best-weld, then by place. [] on error. */
export async function getUserBadges(userId: string): Promise<WeeklyBadge[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("badges")
    .select("id, uid, kind, place, week_number, week_ending, score, weld_title")
    .eq("user_id", userId)
    .order("week_ending", { ascending: false })
    .order("kind", { ascending: false })
    .order("place", { ascending: true })
    .returns<WeeklyBadge[]>();
  if (error) {
    console.error("badges failed:", error.message);
    return [];
  }
  return data ?? [];
}

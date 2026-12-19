import "server-only";
import { headers } from "next/headers";
import { connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp } from "@/lib/ip";
import { VOTES_REQUIRED_TO_UPLOAD } from "@/lib/types";

/**
 * Upload-gate progress for the current request: votes cast by this account plus
 * anonymous votes from this IP. If the IP is unknown or the RPC fails, a signed-in
 * user falls back to their account's own count so they're never wrongly locked out.
 * Returns VOTES_REQUIRED_TO_UPLOAD while fewer than 2 welds exist (see bootstrap below) and
 * for grandfathered accounts (profiles.upload_unlocked).
 */
export async function getVoteProgress(userId: string | null): Promise<number> {
  // Request-time only: without this, the prerender pass starts the RPC fetch and
  // aborts it, which surfaced as "fetch() rejects when the prerender is complete".
  await connection();
  const admin = createAdminClient();

  // Bootstrap: with fewer than 2 welds there is no matchup to vote on, so the
  // gate could never be met. Treat it as satisfied until the arena can run.
  const { count: weldCount } = await admin.from("welds").select("id", { count: "exact", head: true });
  if (weldCount !== null && weldCount < 2) return VOTES_REQUIRED_TO_UPLOAD;

  // Accounts that existed before weekly rankings skip the onboarding gate for good.
  if (userId) {
    const { data: unlocked } = await admin.from("profiles").select("upload_unlocked").eq("id", userId).maybeSingle();
    if ((unlocked as { upload_unlocked?: boolean } | null)?.upload_unlocked) return VOTES_REQUIRED_TO_UPLOAD;
  }
  const accountCount = async () => {
    if (!userId) return 0;
    const { data } = await admin.from("public_profiles").select("vote_count").eq("id", userId).maybeSingle();
    return (data as { vote_count?: number } | null)?.vote_count ?? 0;
  };

  const ip = getClientIp(await headers());
  if (!ip) return accountCount();

  const { data, error } = await admin.rpc("get_vote_progress", { p_ip_hash: hashIp(ip), p_voter: userId });
  if (error || typeof data !== "number") {
    console.error("get_vote_progress failed", error?.message);
    return accountCount();
  }
  return data;
}

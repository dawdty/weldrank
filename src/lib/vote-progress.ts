import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp } from "@/lib/ip";

/**
 * Upload-gate progress for the current request: votes cast by this account plus
 * anonymous votes from this IP. Returns 0 if the IP can't be determined.
 */
export async function getVoteProgress(userId: string | null): Promise<number> {
  const ip = getClientIp(await headers());
  if (!ip) return 0;
  const { data, error } = await createAdminClient().rpc("get_vote_progress", {
    p_ip_hash: hashIp(ip),
    p_voter: userId,
  });
  if (error) {
    console.error("get_vote_progress failed", error.message);
    return 0;
  }
  return typeof data === "number" ? data : 0;
}

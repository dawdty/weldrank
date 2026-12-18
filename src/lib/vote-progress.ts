import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp } from "@/lib/ip";

/**
 * Upload-gate progress for the current request: votes cast by this account plus
 * anonymous votes from this IP. If the IP is unknown or the RPC fails, a signed-in
 * user falls back to their account's own count so they're never wrongly locked out.
 */
export async function getVoteProgress(userId: string | null): Promise<number> {
  const admin = createAdminClient();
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

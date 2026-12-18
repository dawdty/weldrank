import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUser } from "@/lib/supabase/server";
import { getClientIp, hashIp } from "@/lib/ip";
import type { CastVoteResult } from "@/lib/types";


const NO_STORE = { "Cache-Control": "no-store" };

const bodySchema = z
  .object({ winnerId: z.uuid(), loserId: z.uuid() })
  .refine((b) => b.winnerId !== b.loserId, { message: "winnerId and loserId must differ" });

function json(body: unknown, status: number) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "invalid_body" }, 400);

  const ip = getClientIp(request.headers);
  if (!ip) return json({ error: "no_ip" }, 400);

  let ipHash: string;
  try {
    ipHash = hashIp(ip);
  } catch (err) {
    console.error("[api/vote] hashIp failed", err);
    return json({ error: "server_error" }, 500);
  }

  const user = await getUser();

  const { data, error } = await createAdminClient().rpc("cast_vote", {
    p_winner: parsed.data.winnerId,
    p_loser: parsed.data.loserId,
    p_ip_hash: ipHash,
    p_voter: user?.id ?? null,
  });

  if (error) {
    if (error.message?.includes("rate_limited")) return json({ error: "rate_limited" }, 429);
    // Banned account, or an anonymous vote from a banned user's IP hash.
    if (error.message === "banned") return json({ error: "banned" }, 403);
    // From cast_vote: P0002 = weld/profile not found, 22023 = same weld / bad ip hash,
    // P0001 = other raised validation; 22P02/23503 = malformed or dangling ids.
    if (["P0001", "P0002", "22023", "22P02", "23503"].includes(error.code ?? "")) {
      return json({ error: "invalid_vote" }, 400);
    }
    console.error("[api/vote] cast_vote failed", error.code, error.message);
    return json({ error: "server_error" }, 500);
  }

  const row = (Array.isArray(data) ? data[0] : data) as CastVoteResult | undefined;
  if (!row) return json({ error: "server_error" }, 500);

  const result: CastVoteResult = {
    winner_score: Number(row.winner_score),
    loser_score: Number(row.loser_score),
    vote_count: Number(row.vote_count ?? 0),
  };
  return json(result, 200);
}

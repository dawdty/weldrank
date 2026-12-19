import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const BATCH = 100;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/**
 * GET /api/cron/purge-storage (Vercel cron, Authorization: Bearer $CRON_SECRET).
 * Deletes storage objects queued by run_weekly_reset (the weekly board clear) and dequeues them.
 */
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  let removed = 0;
  for (let round = 0; round < 50; round++) {
    const { data, error } = await admin
      .from("storage_purge_queue")
      .select("bucket, path")
      .order("queued_at")
      .limit(BATCH)
      .returns<{ bucket: string; path: string }[]>();
    if (error) return Response.json({ error: error.message, removed }, { status: 500 });
    if (!data.length) break;

    const byBucket = new Map<string, string[]>();
    for (const r of data) byBucket.set(r.bucket, [...(byBucket.get(r.bucket) ?? []), r.path]);
    for (const [bucket, paths] of byBucket) {
      // remove() succeeds for paths that are already gone, so a retry never sticks.
      const { error: rmError } = await admin.storage.from(bucket).remove(paths);
      if (rmError) return Response.json({ error: rmError.message, removed }, { status: 500 });
      const { error: delError } = await admin.from("storage_purge_queue").delete().eq("bucket", bucket).in("path", paths);
      if (delError) return Response.json({ error: delError.message, removed }, { status: 500 });
      removed += paths.length;
    }
  }
  return Response.json({ ok: true, removed });
}

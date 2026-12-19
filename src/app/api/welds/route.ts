import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { classifyWeld, SiglipError } from "@/lib/siglip";
import { getVoteProgress } from "@/lib/vote-progress";
import { isUserBanned } from "@/lib/admin";
import {
  MAX_UPLOAD_BYTES,
  VOTES_REQUIRED_TO_UPLOAD,
  WELD_BUCKET,
  WELD_MIN_CONFIDENCE,
  type SiglipResult,
  type WeldWithMeta,
} from "@/lib/types";
import { reencodeWeldImage, ReencodeError } from "@/app/upload/_lib/reencode";
import { autoWeldTitle } from "@/app/upload/_lib/auto-title";
import { DUPLICATE_MAX_DISTANCE, imageDHash } from "@/lib/image-hash";

export const maxDuration = 60;

/** Minimum gap between two uploads from the same user. */
const UPLOAD_COOLDOWN_MS = 10_000;
/** Multipart framing + title on top of the file itself. */
const MULTIPART_SLACK_BYTES = 64 * 1024;

/** Optional: missing or whitespace-only → undefined, and a title is generated from the SigLIP tags. */
const titleSchema = z
  .string({ error: "The title must be text." })
  .trim()
  .max(80, "Titles can be at most 80 characters.")
  .optional()
  .transform((v) => (v ? v : undefined));

function err(status: number, error: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

export async function POST(request: NextRequest) {
  // 1. Auth
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return err(401, "Sign in to upload a weld.");

  // 1b. Bans (the DB also rejects banned authors on insert). Fail closed.
  try {
    if (await isUserBanned(user.id)) return err(403, "banned");
  } catch (e) {
    console.error("[api/welds] ban check failed", e);
    return err(503, "Couldn't verify your account right now. Try again.");
  }

  // 2. Vote gate (account votes + anonymous votes from this IP)
  const voteCount = await getVoteProgress(user.id);
  if (voteCount < VOTES_REQUIRED_TO_UPLOAD) {
    return err(403, `Vote on at least ${VOTES_REQUIRED_TO_UPLOAD} matchups before uploading (${voteCount}/${VOTES_REQUIRED_TO_UPLOAD}).`, {
      vote_count: voteCount,
      required: VOTES_REQUIRED_TO_UPLOAD,
    });
  }

  // 3. Body size (cheap check before buffering the multipart body)
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + MULTIPART_SLACK_BYTES) {
    return err(413, "That image is over 1 MB. It should have been compressed in your browser, so try again.");
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return err(400, "Expected a multipart form with a file and an optional title.");
  }

  const title = titleSchema.safeParse(form.get("title") ?? undefined);
  if (!title.success) return err(400, title.error.issues[0]?.message ?? "Invalid title.");

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return err(400, "Attach an image.");
  if (file.size > MAX_UPLOAD_BYTES) {
    return err(413, "That image is over 1 MB. It should have been compressed in your browser, so try again.");
  }

  const admin = createAdminClient();

  // 4. Rate limit: one upload per 10 s per user
  const since = new Date(Date.now() - UPLOAD_COOLDOWN_MS).toISOString();
  const { count: recent, error: recentError } = await admin
    .from("welds")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if (recentError) return err(500, "Couldn't check your recent uploads. Try again.");
  if ((recent ?? 0) > 0) {
    return NextResponse.json(
      { error: "You just uploaded a weld. Wait 10 seconds before the next one." },
      { status: 429, headers: { "Retry-After": String(UPLOAD_COOLDOWN_MS / 1000) } },
    );
  }

  // 5. Re-encode server-side. Never store or classify the client's bytes as-is.
  let image;
  try {
    image = await reencodeWeldImage(Buffer.from(await file.arrayBuffer()), MAX_UPLOAD_BYTES);
  } catch (e) {
    if (e instanceof ReencodeError) return err(e.kind === "too_large" ? 413 : 400, e.message);
    console.error("[api/welds] re-encode failed", e);
    return err(400, "We couldn't process that image.");
  }

  // 6. Duplicate guard: claim the image's perceptual hash (atomic in the database). Any
  // failure from here on releases the claim so the user can retry the same photo.
  let claimId: number;
  try {
    const { data: claim, error: claimError } = await admin.rpc("claim_weld_image_hash", {
      p_user: user.id,
      p_hash: await imageDHash(image.buffer),
      p_max_distance: DUPLICATE_MAX_DISTANCE,
    });
    if (claimError) throw claimError;
    if (claim == null) {
      return err(409, "This image has already been uploaded to WeldRank. Post a photo of a different weld.");
    }
    claimId = Number(claim);
  } catch (e) {
    console.error("[api/welds] image hash claim failed", e);
    return err(500, "Couldn't check whether this image was already posted. Try again.");
  }
  const releaseClaim = async () => {
    const { error } = await admin.from("weld_image_hashes").delete().eq("id", claimId);
    if (error) console.error("[api/welds] releasing image hash failed", claimId, error.message);
  };

  // 7. SigLIP verdict. No verdict means no upload.
  let verdict: SiglipResult;
  try {
    verdict = await classifyWeld(image.buffer);
  } catch (e) {
    await releaseClaim();
    if (e instanceof SiglipError && e.kind === "rejected_input") {
      return err(400, "The weld checker couldn't read that image. Try a different photo.");
    }
    console.error("[api/welds] SigLIP unavailable", e);
    return err(503, "The weld checker is offline right now, so we can't verify uploads. Try again in a few minutes.");
  }

  // Defence in depth: enforce the cutoff here too, in case the service runs with a lower threshold.
  if (!verdict.is_weld || verdict.weld_confidence < WELD_MIN_CONFIDENCE) {
    await releaseClaim();
    return err(
      422,
      "Our checker isn't sure this is a weld. Try a clear close-up of the weld bead or joint, in good light and filling most of the frame.",
      { weld_confidence: verdict.weld_confidence },
    );
  }

  // User title verbatim (trimmed); otherwise name it from the detected tags.
  const tags = verdict.tags.map((t) => t.label);
  const finalTitle = title.data ?? autoWeldTitle(tags);

  // 8. Store + insert (service role: users have no insert policy on welds)
  const weldId = crypto.randomUUID();
  const imagePath = `${user.id}/${weldId}.webp`;

  const { error: uploadError } = await admin.storage.from(WELD_BUCKET).upload(imagePath, image.buffer, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (uploadError) {
    await releaseClaim();
    console.error("[api/welds] storage upload failed", uploadError);
    return err(500, "Couldn't save your image. Try again.");
  }

  const { error: insertError } = await admin.from("welds").insert({
    id: weldId,
    user_id: user.id,
    title: finalTitle,
    image_path: imagePath,
    width: image.width,
    height: image.height,
    bytes: image.bytes,
    tags,
    weld_confidence: verdict.weld_confidence,
  });
  if (insertError) {
    console.error("[api/welds] insert failed", insertError);
    await admin.storage.from(WELD_BUCKET).remove([imagePath]);
    await releaseClaim();
    return err(500, "Couldn't save your weld. Try again.");
  }

  // Link the hash to its weld (lets the owner's delete free it).
  const { error: linkError } = await admin.from("weld_image_hashes").update({ weld_id: weldId }).eq("id", claimId);
  if (linkError) console.error("[api/welds] linking image hash failed", claimId, linkError.message);

  // 9. Read back the public representation
  const { data: weld } = await admin.from("weld_feed").select("*").eq("id", weldId).maybeSingle<WeldWithMeta>();
  if (weld) return NextResponse.json({ weld }, { status: 201 });

  // Insert succeeded but the view read failed: build the row ourselves.
  const { data: author } = await admin
    .from("public_profiles")
    .select("username, weekly_score")
    .eq("id", user.id)
    .maybeSingle<{ username: string; weekly_score: number }>();
  const fallback: WeldWithMeta = {
    id: weldId,
    user_id: user.id,
    username: author?.username ?? "",
    title: finalTitle,
    image_path: imagePath,
    width: image.width,
    height: image.height,
    score: 0, // new welds start at 0 (column default)
    wins: 0,
    losses: 0,
    tags,
    weld_confidence: verdict.weld_confidence,
    created_at: new Date().toISOString(),
    comment_count: 0,
    top_comment_body: null,
    top_comment_score: null,
    top_comment_username: null,
    source_credit: null,
    source_url: null,
    source_license: null,
    author_avatar_path: null,
    author_score: author?.weekly_score ?? 0,
    top_comment_author_score: null,
  };
  return NextResponse.json({ weld: fallback }, { status: 201 });
}

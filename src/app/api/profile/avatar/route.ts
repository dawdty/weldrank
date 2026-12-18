import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { classifyAvatar, ModerationError } from "@/lib/moderation";
import { isUserBanned } from "@/lib/admin";
import { AVATAR_BUCKET, MAX_AVATAR_UPLOAD_BYTES, type ModerationResult } from "@/lib/types";
import { AvatarImageError, processAvatarImage } from "./_lib/avatar-image";

export const maxDuration = 30;

/** Minimum gap between two avatar changes from the same user. */
const AVATAR_COOLDOWN_MS = 30_000;
/** Multipart framing on top of the file itself. */
const MULTIPART_SLACK_BYTES = 16 * 1024;

function err(status: number, error: string, headers?: HeadersInit) {
  return NextResponse.json({ error }, { status, headers });
}

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

/**
 * POST /api/profile/avatar — multipart `file`.
 * 201 { avatar_path } | 400 | 401 | 413 | 422 (moderation) | 429 | 503 (checker offline) | 500
 */
export async function POST(request: NextRequest) {
  // 1. Auth
  const user = await currentUser();
  if (!user) return err(401, "Sign in to change your profile photo.");

  // 1b. Banned users can't set a new photo (removing one stays allowed). Fail closed.
  try {
    if (await isUserBanned(user.id)) return err(403, "banned");
  } catch (e) {
    console.error("[api/profile/avatar] ban check failed", e);
    return err(503, "Couldn't verify your account right now. Try again.");
  }

  // 2. Size (cheap check before buffering the multipart body)
  const tooLarge = `That image is over ${MAX_AVATAR_UPLOAD_BYTES / 1_000_000} MB.`;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_AVATAR_UPLOAD_BYTES + MULTIPART_SLACK_BYTES) return err(413, tooLarge);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return err(400, "Expected a multipart form with a file.");
  }
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return err(400, "Attach an image.");
  if (file.size > MAX_AVATAR_UPLOAD_BYTES) return err(413, tooLarge);

  // 3. Decode + normalise to exactly 250×250 WebP (rejects non-images)
  let image: Buffer;
  try {
    image = await processAvatarImage(Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    if (e instanceof AvatarImageError) return err(e.kind === "too_large" ? 413 : 400, e.message);
    console.error("[api/profile/avatar] processing failed", e);
    return err(400, "We couldn't process that image.");
  }

  const admin = createAdminClient();

  // 4. Rate limit: claim the slot atomically (conditional UPDATE; concurrent requests
  //    serialise on the row lock and only one sees the old timestamp).
  const now = new Date();
  const nowIso = now.toISOString();
  const sinceIso = new Date(now.getTime() - AVATAR_COOLDOWN_MS).toISOString();
  const { data: claimed, error: claimError } = await admin
    .from("profiles")
    .update({ avatar_updated_at: nowIso })
    .eq("id", user.id)
    .or(`avatar_updated_at.is.null,avatar_updated_at.lte."${sinceIso}"`)
    .select("avatar_path");
  if (claimError) {
    console.error("[api/profile/avatar] rate-limit claim failed", claimError);
    return err(500, "Couldn't update your photo. Try again.");
  }
  const claimedRow = (claimed as { avatar_path: string | null }[] | null)?.[0];
  if (!claimedRow) {
    return err(429, "You just changed your photo. Wait 30 seconds before trying again.", {
      "Retry-After": String(AVATAR_COOLDOWN_MS / 1000),
    });
  }
  const previousPath = claimedRow.avatar_path;

  // Give the slot back when the failure wasn't the user's doing.
  const releaseSlot = () =>
    admin.from("profiles").update({ avatar_updated_at: null }).eq("id", user.id).eq("avatar_updated_at", nowIso);

  // 5. Moderation. No verdict means no upload.
  let verdict: ModerationResult;
  try {
    verdict = await classifyAvatar(image);
  } catch (e) {
    await releaseSlot();
    if (e instanceof ModerationError && e.kind === "rejected_input") {
      return err(400, "The photo checker couldn't read that image. Try a different photo.");
    }
    console.error("[api/profile/avatar] moderation unavailable", e);
    return err(503, "The photo checker is offline right now, so we can't accept new photos. Try again in a few minutes.");
  }
  if (!verdict.allowed) {
    return err(
      422,
      "That photo didn't pass our content check. Profile photos can't contain nudity, sexual content or gore. Pick a different photo.",
    );
  }

  // 6. Store under a fresh path (immutable URL, no CDN staleness), then point the profile at it.
  const avatarPath = `${user.id}/${crypto.randomUUID()}.webp`;
  const { error: uploadError } = await admin.storage.from(AVATAR_BUCKET).upload(avatarPath, image, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (uploadError) {
    console.error("[api/profile/avatar] storage upload failed", uploadError);
    await releaseSlot();
    return err(500, "Couldn't save your photo. Try again.");
  }

  const { error: updateError } = await admin.from("profiles").update({ avatar_path: avatarPath }).eq("id", user.id);
  if (updateError) {
    console.error("[api/profile/avatar] profile update failed", updateError);
    await admin.storage.from(AVATAR_BUCKET).remove([avatarPath]);
    await releaseSlot();
    return err(500, "Couldn't save your photo. Try again.");
  }

  // 7. Best-effort cleanup of the previous object.
  if (previousPath && previousPath !== avatarPath) {
    const { error: removeError } = await admin.storage.from(AVATAR_BUCKET).remove([previousPath]);
    if (removeError) console.error("[api/profile/avatar] failed to remove previous avatar", removeError);
  }

  return NextResponse.json({ avatar_path: avatarPath }, { status: 201 });
}

/** DELETE /api/profile/avatar → 200 { avatar_path: null } | 401 | 500 */
export async function DELETE() {
  const user = await currentUser();
  if (!user) return err(401, "Sign in to change your profile photo.");

  const admin = createAdminClient();
  const { data: before, error: readError } = await admin
    .from("profiles")
    .select("avatar_path")
    .eq("id", user.id)
    .maybeSingle<{ avatar_path: string | null }>();
  if (readError) {
    console.error("[api/profile/avatar] read failed", readError);
    return err(500, "Couldn't remove your photo. Try again.");
  }
  const previousPath = before?.avatar_path ?? null;
  if (!previousPath) return NextResponse.json({ avatar_path: null });

  // Clear only if it's still the path we read (a concurrent upload wins).
  const { error: updateError } = await admin
    .from("profiles")
    .update({ avatar_path: null })
    .eq("id", user.id)
    .eq("avatar_path", previousPath);
  if (updateError) {
    console.error("[api/profile/avatar] clear failed", updateError);
    return err(500, "Couldn't remove your photo. Try again.");
  }

  const { error: removeError } = await admin.storage.from(AVATAR_BUCKET).remove([previousPath]);
  if (removeError) console.error("[api/profile/avatar] failed to remove avatar object", removeError);

  return NextResponse.json({ avatar_path: null });
}

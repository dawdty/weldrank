import { AVATAR_BUCKET, WELD_BUCKET } from "@/lib/types";

/** Public URL for an image in the `welds` storage bucket. */
export function weldImageUrl(imagePath: string) {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${WELD_BUCKET}/${imagePath}`;
}

export function accountAgeDays(createdAt: string, now = Date.now()) {
  return Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 86_400_000));
}

/** Public URL for a profile picture in the `avatars` bucket. */
export function avatarUrl(avatarPath: string) {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${AVATAR_BUCKET}/${avatarPath}`;
}

/**
 * Signed whole-number score with thousands separators: "+16", "−24" (U+2212 minus), "0".
 * Weld scores are Elo starting at 0, and user scores are sums of weld scores, so either may be
 * negative. Rounds first, so -0.4 reads "0", never "−0".
 */
export function formatScore(n: number) {
  const r = Math.round(n);
  if (r === 0 || !Number.isFinite(r)) return "0";
  const abs = Math.abs(r).toLocaleString("en-US");
  return r > 0 ? `+${abs}` : `\u2212${abs}`;
}

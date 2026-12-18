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

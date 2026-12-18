/**
 * Server-side normalisation of uploaded profile pictures (sharp). Client bytes
 * are never stored or screened as-is: decode → auto-orient (EXIF) → flatten
 * alpha (so moderation sees exactly what is displayed) → cover-resize to
 * exactly AVATAR_SIZE×AVATAR_SIZE → WebP q85 with all metadata stripped
 * (sharp writes no EXIF/ICC/XMP unless asked to).
 *
 * Kept free of `server-only` so ../_test/verify-avatar.mjs can run it under plain node.
 */
import sharp, { type Metadata } from "sharp";

export const AVATAR_IMAGE = {
  size: 250, // = AVATAR_SIZE in src/lib/types.ts
  quality: 85,
  /** Hard cap matching the `avatars` bucket file_size_limit. */
  maxBytes: 200_000,
  minEdge: 16,
  /** ~50 MP decode guard against decompression bombs. */
  limitInputPixels: 50_000_000,
} as const;

export type AvatarImageErrorKind = "not_image" | "too_small" | "too_large";

export class AvatarImageError extends Error {
  readonly kind: AvatarImageErrorKind;
  constructor(kind: AvatarImageErrorKind, message: string) {
    super(message);
    this.name = "AvatarImageError";
    this.kind = kind;
  }
}

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "heif", "avif", "gif", "tiff"]);

export async function processAvatarImage(input: Buffer): Promise<Buffer> {
  const opts = { limitInputPixels: AVATAR_IMAGE.limitInputPixels, animated: false } as const;
  let meta: Metadata;
  try {
    meta = await sharp(input, opts).metadata();
  } catch {
    throw new AvatarImageError("not_image", "That file isn't a readable image.");
  }
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format) || !meta.width || !meta.height) {
    throw new AvatarImageError("not_image", "That file isn't a supported image (JPEG, PNG, WebP or HEIC).");
  }
  if (Math.min(meta.width, meta.height) < AVATAR_IMAGE.minEdge) {
    throw new AvatarImageError("too_small", `Images must be at least ${AVATAR_IMAGE.minEdge} px on each side.`);
  }

  let data: Buffer;
  try {
    data = await sharp(input, opts)
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize(AVATAR_IMAGE.size, AVATAR_IMAGE.size, { fit: "cover", position: "centre" })
      .webp({ quality: AVATAR_IMAGE.quality, effort: 5, smartSubsample: true })
      .toBuffer();
  } catch {
    throw new AvatarImageError("not_image", "We couldn't process that image.");
  }

  // Trust but verify: the stored object must be exactly size×size WebP.
  const out = await sharp(data).metadata();
  if (out.format !== "webp" || out.width !== AVATAR_IMAGE.size || out.height !== AVATAR_IMAGE.size) {
    throw new AvatarImageError("not_image", "We couldn't process that image.");
  }
  if (data.length > AVATAR_IMAGE.maxBytes) {
    throw new AvatarImageError("too_large", "That image couldn't be compressed small enough.");
  }
  return data;
}

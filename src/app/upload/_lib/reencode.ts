/**
 * Server-side normalisation of uploaded weld photos (sharp). The route never
 * trusts client bytes: whatever arrives is decoded, auto-oriented, resized,
 * stripped of all metadata and re-encoded as WebP before SigLIP sees it or it
 * reaches storage.
 *
 * Parameters (kept in step with src/lib/image-compression.ts):
 * - rotate() bakes EXIF orientation into the pixels, then the metadata is dropped.
 *   sharp writes no EXIF/ICC/XMP unless .withMetadata()/.keepMetadata() is called.
 * - Resize to fit inside 1600×1600 with withoutEnlargement.
 * - WebP q=82, effort 5, smartSubsample (keeps chroma edges sharp on coloured
 *   heat tint), then q 74 → 66 → 58 → 50 until under the 1 MB cap. As a last
 *   resort, shrink the dimensions by 15% per step.
 *
 * Kept free of `server-only` so ./verify-reencode.mjs can run it under plain node.
 */
import sharp, { type Metadata } from "sharp";

export const REENCODE = {
  maxEdge: 1600,
  qualities: [82, 74, 66, 58, 50] as const,
  maxBytes: 1_000_000,
  minEdge: 200,
  /** ~80 MP decode guard against decompression bombs. */
  limitInputPixels: 80_000_000,
} as const;

export type ReencodeErrorKind = "not_image" | "too_small" | "too_large";

export class ReencodeError extends Error {
  readonly kind: ReencodeErrorKind;
  constructor(kind: ReencodeErrorKind, message: string) {
    super(message);
    this.name = "ReencodeError";
    this.kind = kind;
  }
}

export type ReencodedImage = {
  buffer: Buffer;
  width: number;
  height: number;
  bytes: number;
  quality: number;
};

const ALLOWED_FORMATS = new Set(["jpeg", "png", "webp", "heif", "avif", "gif", "tiff"]);

export async function reencodeWeldImage(input: Buffer, maxBytes: number = REENCODE.maxBytes): Promise<ReencodedImage> {
  let meta: Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: REENCODE.limitInputPixels }).metadata();
  } catch {
    throw new ReencodeError("not_image", "That file isn't a readable image.");
  }
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format) || !meta.width || !meta.height) {
    throw new ReencodeError("not_image", "That file isn't a supported image (JPEG, PNG, WebP or HEIC).");
  }
  // EXIF orientations 5–8 swap width and height.
  const rotated = (meta.orientation ?? 1) >= 5;
  const w = rotated ? meta.height : meta.width;
  const h = rotated ? meta.width : meta.height;
  if (Math.min(w, h) < REENCODE.minEdge) {
    throw new ReencodeError("too_small", `Images must be at least ${REENCODE.minEdge} px on each side.`);
  }

  let edge = Math.min(REENCODE.maxEdge, Math.max(w, h));
  for (let shrink = 0; shrink < 4; shrink++) {
    for (const quality of REENCODE.qualities) {
      const { data, info } = await sharp(input, { limitInputPixels: REENCODE.limitInputPixels })
        .rotate()
        .resize({ width: edge, height: edge, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .webp({ quality, effort: 5, smartSubsample: true })
        .toBuffer({ resolveWithObject: true });
      if (data.length < maxBytes) {
        return { buffer: data, width: info.width, height: info.height, bytes: data.length, quality };
      }
    }
    edge = Math.round(edge * 0.85);
  }
  throw new ReencodeError("too_large", "We couldn't compress that image under 1 MB.");
}

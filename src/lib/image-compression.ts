/**
 * Client-side weld photo compression.
 *
 * Why these settings
 * ------------------
 * SigLIP 2 classifies at 224–512 px, but people judge welds on fine texture:
 * bead ripples, toe lines, undercut, porosity, spatter. So we keep plenty of
 * pixels and choose the codec for texture retention rather than shrinking hard.
 *
 * - Long edge capped at 1600 px (never upscaled). Plenty for a full-width card on
 *   a retina phone and for zooming into a bead, and about 4× fewer pixels than a
 *   12 MP phone photo.
 * - WebP (lossy). At the same byte budget it keeps high-frequency detail (ripples,
 *   edges) better than baseline JPEG, which smears it into 8×8 block artefacts. It
 *   is also the format the server stores. If the browser can't encode WebP (older
 *   Safari's canvas silently falls back to PNG) we use JPEG instead. The server
 *   re-encodes to WebP either way.
 * - Adaptive quality: start at q=0.86 and binary-search down (never below 0.5)
 *   so the file lands in about 400–600 KB. Only if q=0.5 still won't fit under the
 *   hard cap (950 KB, leaving room for multipart overhead under the 1 MB server
 *   limit) do we shrink the dimensions by 15% and try again.
 * - Downscaling halves the image step by step before the final high-quality
 *   resample. One big jump with the browser's bilinear filter aliases bead ripples
 *   into moiré.
 * - Metadata is removed because we redraw to a canvas, so EXIF (GPS location,
 *   camera serial) never leaves the device. Orientation is applied first: modern
 *   browsers honour EXIF orientation in createImageBitmap/<img>, and
 *   browser-image-compression's decoder is the fallback for anything else.
 * - Accepted: JPEG, PNG, WebP, and HEIC/HEIF/AVIF when the browser can decode
 *   them (Safari can). Anything else gets a friendly error.
 */
import imageCompression from "browser-image-compression";

export const COMPRESSION = {
  maxEdge: 1600,
  targetBytes: 600_000,
  floorBytes: 400_000,
  hardCapBytes: 950_000,
  startQuality: 0.86,
  minQuality: 0.5,
  /** Reject absurd originals before decoding (decoding 200 MP would freeze the tab). */
  maxInputBytes: 40_000_000,
  maxInputPixels: 80_000_000,
} as const;

export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/avif",
] as const;

/** For `<input accept>`. */
export const ACCEPT_ATTR = [...ACCEPTED_IMAGE_TYPES, ".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".avif"].join(",");

export class ImageCompressionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageCompressionError";
  }
}

export type CompressedImage = {
  file: File;
  originalBytes: number;
  originalWidth: number;
  originalHeight: number;
  bytes: number;
  width: number;
  height: number;
  quality: number;
  mimeType: "image/webp" | "image/jpeg";
};

const EXT_RE = /\.(jpe?g|png|webp|heic|heif|avif)$/i;

function isAcceptedType(file: File) {
  if ((ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) return true;
  // Some browsers report HEIC as "" — fall back to the extension.
  return file.type === "" && EXT_RE.test(file.name);
}

type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

async function decode(file: File): Promise<Decoded> {
  // Preferred path: createImageBitmap applies EXIF orientation ("from-image").
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Fall through to the library decoder (handles <img> + EXIF fallback).
    }
  }
  try {
    const [img] = await imageCompression.drawFileInCanvas(file, { useWebWorker: false });
    const width = "naturalWidth" in img ? img.naturalWidth : img.width;
    const height = "naturalHeight" in img ? img.naturalHeight : img.height;
    return {
      source: img,
      width,
      height,
      close: () => {
        if ("close" in img) img.close();
      },
    };
  } catch {
    const heic = /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name);
    throw new ImageCompressionError(
      heic
        ? "Your browser can't read HEIC photos. Export it as JPEG (on iPhone: Settings → Camera → Formats → Most Compatible) and try again."
        : "We couldn't read that image. It might be corrupt or in an unsupported format.",
    );
  }
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new ImageCompressionError("Your browser couldn't process the image (no canvas support).");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** Halve repeatedly, then do one final high-quality resample. Limits aliasing. */
function resample(src: Decoded, targetW: number, targetH: number): HTMLCanvasElement {
  let cur: CanvasImageSource = src.source;
  let curW = src.width;
  let curH = src.height;
  while (curW > targetW * 2 && curH > targetH * 2) {
    const nextW = Math.max(targetW, Math.round(curW / 2));
    const nextH = Math.max(targetH, Math.round(curH / 2));
    const { canvas, ctx } = makeCanvas(nextW, nextH);
    ctx.drawImage(cur, 0, 0, nextW, nextH);
    cur = canvas;
    curW = nextW;
    curH = nextH;
  }
  const { canvas, ctx } = makeCanvas(targetW, targetH);
  // Flatten transparency (PNG) onto white rather than black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(cur, 0, 0, targetW, targetH);
  return canvas;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new ImageCompressionError("Couldn't encode the image."))),
      type,
      quality,
    ),
  );
}

let webpSupport: boolean | null = null;
async function canEncodeWebp() {
  if (webpSupport !== null) return webpSupport;
  try {
    const { canvas } = makeCanvas(2, 2);
    const blob = await toBlob(canvas, "image/webp", 0.8);
    webpSupport = blob.type === "image/webp";
  } catch {
    webpSupport = false;
  }
  return webpSupport;
}

/**
 * Largest quality in [minQuality, startQuality] whose output is ≤ targetBytes.
 * Returns the best blob found, or the minQuality blob when nothing fits.
 */
async function searchQuality(canvas: HTMLCanvasElement, type: string) {
  const { startQuality, minQuality, targetBytes, floorBytes } = COMPRESSION;
  const first = await toBlob(canvas, type, startQuality);
  if (first.size <= targetBytes) return { blob: first, q: startQuality };

  let lo: number = minQuality;
  let hi: number = startQuality;
  let fitted: { blob: Blob; q: number } | null = null;
  for (let i = 0; i < 6; i++) {
    const q = Math.round(((lo + hi) / 2) * 100) / 100;
    const blob = await toBlob(canvas, type, q);
    if (blob.size <= targetBytes) {
      fitted = { blob, q };
      if (blob.size >= floorBytes) break; // in the sweet spot
      lo = q;
    } else {
      hi = q;
    }
    if (hi - lo < 0.02) break;
  }
  if (fitted) return fitted;
  const atMin = await toBlob(canvas, type, minQuality);
  return { blob: atMin, q: minQuality };
}

export async function compressWeldImage(file: File): Promise<CompressedImage> {
  if (!isAcceptedType(file)) {
    throw new ImageCompressionError("That file type isn't supported. Use a JPEG, PNG, WebP or HEIC photo.");
  }
  if (file.size > COMPRESSION.maxInputBytes) {
    throw new ImageCompressionError("That file is over 40 MB. Pick a smaller photo.");
  }

  const decoded = await decode(file);
  try {
    const { width: ow, height: oh } = decoded;
    if (!ow || !oh) throw new ImageCompressionError("That image has no pixels.");
    if (ow * oh > COMPRESSION.maxInputPixels) {
      throw new ImageCompressionError("That image is too large to process in the browser.");
    }
    if (Math.min(ow, oh) < 200) {
      throw new ImageCompressionError("That image is too small. Use a photo at least 200 px on each side.");
    }

    const type = (await canEncodeWebp()) ? "image/webp" : "image/jpeg";
    let scale = Math.min(1, COMPRESSION.maxEdge / Math.max(ow, oh));

    for (let attempt = 0; attempt < 5; attempt++) {
      const w = Math.max(1, Math.round(ow * scale));
      const h = Math.max(1, Math.round(oh * scale));
      const canvas = resample(decoded, w, h);
      const { blob, q } = await searchQuality(canvas, type);
      if (blob.size <= COMPRESSION.hardCapBytes) {
        const ext = type === "image/webp" ? "webp" : "jpg";
        const base = file.name.replace(/\.[^.]+$/, "") || "weld";
        return {
          file: new File([blob], `${base}.${ext}`, { type, lastModified: Date.now() }),
          originalBytes: file.size,
          originalWidth: ow,
          originalHeight: oh,
          bytes: blob.size,
          width: w,
          height: h,
          quality: q,
          mimeType: type,
        };
      }
      scale *= 0.85;
    }
    throw new ImageCompressionError("We couldn't get this image under 1 MB. Try a different photo.");
  } finally {
    decoded.close();
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

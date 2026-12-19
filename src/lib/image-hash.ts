import "server-only";
import sharp from "sharp";

/** Hashes within this many differing bits (of 256) count as the same image. */
export const DUPLICATE_MAX_DISTANCE = 20;

/**
 * 256-bit perceptual difference hash (dHash): greyscale, squash to 17×16, and set one bit per
 * pixel for "brighter than its right neighbour". Survives re-saving, resizing and recompression;
 * returned as a string of 256 '0'/'1' (Postgres bit(256) literal).
 */
export async function imageDHash(input: Buffer): Promise<string> {
  const { data } = await sharp(input)
    .rotate()
    .flatten({ background: "#808080" })
    .greyscale()
    .resize(17, 16, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let bits = "";
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      bits += data[y * 17 + x] > data[y * 17 + x + 1] ? "1" : "0";
    }
  }
  return bits;
}

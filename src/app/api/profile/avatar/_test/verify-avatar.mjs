// Sanity check for the avatar pipeline: node src/app/api/profile/avatar/_test/verify-avatar.mjs
// Feeds portrait, landscape, tiny, EXIF-rotated, transparent and already-square inputs
// through processAvatarImage and asserts exactly 250×250 WebP with no metadata.
import assert from "node:assert/strict";
import sharp from "sharp";
import { processAvatarImage, AvatarImageError } from "../_lib/avatar-image.ts";

function gradient(w, h, channels = 3) {
  const buf = Buffer.alloc(w * h * channels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * channels;
      buf[i] = (x * 255) / w;
      buf[i + 1] = (y * 255) / h;
      buf[i + 2] = 128 + 100 * Math.sin((x + y) / 9);
      if (channels === 4) buf[i + 3] = x < w / 2 ? 0 : 255;
    }
  }
  return buf;
}

async function make(w, h, { format = "jpeg", orientation, channels = 3 } = {}) {
  let img = sharp(gradient(w, h, channels), { raw: { width: w, height: h, channels } });
  if (orientation) img = img.withMetadata({ orientation });
  return img.toFormat(format).toBuffer();
}

const cases = [
  ["portrait 1200×3000 jpeg", () => make(1200, 3000)],
  ["landscape 4000×1000 jpeg", () => make(4000, 1000)],
  ["square 250×250 png", () => make(250, 250, { format: "png" })],
  ["tiny 40×24 png (upscaled)", () => make(40, 24, { format: "png" })],
  ["EXIF orientation 6, stored 1600×900", () => make(1600, 900, { orientation: 6 })],
  ["EXIF orientation 8, stored 300×1200", () => make(300, 1200, { orientation: 8 })],
  ["transparent png 800×600", () => make(800, 600, { format: "png", channels: 4 })],
  ["webp 251×249", () => make(251, 249, { format: "webp" })],
];

let failed = 0;
for (const [name, build] of cases) {
  try {
    const input = await build();
    const out = await processAvatarImage(input);
    const meta = await sharp(out).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, 250);
    assert.equal(meta.height, 250);
    assert.equal(meta.orientation, undefined, "orientation tag stripped");
    assert.equal(meta.exif, undefined, "no EXIF");
    assert.equal(meta.icc, undefined, "no ICC");
    assert.equal(meta.hasAlpha, false, "alpha flattened");
    assert.ok(out.length < 200_000, `under bucket limit (${out.length})`);
    console.log(`ok   ${name} → ${meta.width}×${meta.height} ${meta.format}, ${out.length} B`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}:`, e);
  }
}

// EXIF rotation is baked in: orientation 6 (90° CW) of a left-dark/right-bright image
// becomes top-dark/bottom-bright.
{
  const input = await make(1600, 900, { orientation: 6 });
  const { data } = await sharp(await processAvatarImage(input)).raw().toBuffer({ resolveWithObject: true });
  const px = (x, y) => data[(y * 250 + x) * 3];
  try {
    assert.ok(px(125, 5) < px(125, 244), "rotated red gradient runs top→bottom");
    console.log("ok   EXIF orientation applied to pixels");
  } catch (e) {
    failed++;
    console.error("FAIL EXIF orientation:", e.message);
  }
}

// Rejections
for (const [name, input, kind] of [
  ["not an image", Buffer.from("hello, definitely not a picture"), "not_image"],
  ["8×8 too small", await make(8, 8, { format: "png" }), "too_small"],
]) {
  try {
    await processAvatarImage(input);
    failed++;
    console.error(`FAIL ${name}: accepted`);
  } catch (e) {
    if (e instanceof AvatarImageError && e.kind === kind) console.log(`ok   rejects ${name} (${kind})`);
    else {
      failed++;
      console.error(`FAIL ${name}:`, e);
    }
  }
}

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("all avatar pipeline checks passed");

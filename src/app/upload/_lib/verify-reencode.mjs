// Sanity check for the server re-encode: node src/app/upload/_lib/verify-reencode.mjs
// Generates worst-case (noisy, texture-heavy) and typical images, runs them
// through reencodeWeldImage and asserts the size/dimension/metadata guarantees.
import sharp from "sharp";
import { reencodeWeldImage } from "./reencode.ts";

function noise(w, h, amount) {
  const buf = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      // bead-like ripples + random noise
      const ripple = 128 + 90 * Math.sin(x / 6 + Math.sin(y / 40) * 4);
      for (let c = 0; c < 3; c++) buf[i + c] = Math.max(0, Math.min(255, ripple + (Math.random() - 0.5) * amount));
    }
  }
  return buf;
}

async function make(w, h, amount, { orientation } = {}) {
  let img = sharp(noise(w, h, amount), { raw: { width: w, height: h, channels: 3 } });
  if (orientation) img = img.withMetadata({ orientation, exif: { IFD0: { Make: "TestCam", Copyright: "secret-gps" } } });
  return img.jpeg({ quality: 95 }).toBuffer();
}

const cases = [
  { name: "12MP pure noise (worst case)", w: 4032, h: 3024, amount: 255 },
  { name: "12MP ripples + light noise", w: 4032, h: 3024, amount: 40 },
  { name: "portrait EXIF orientation 6", w: 3000, h: 2000, amount: 60, orientation: 6 },
  { name: "small 800x600 (no upscale)", w: 800, h: 600, amount: 60 },
];

let failed = false;
for (const c of cases) {
  const input = await make(c.w, c.h, c.amount, { orientation: c.orientation });
  const t = performance.now();
  const out = await reencodeWeldImage(input);
  const ms = Math.round(performance.now() - t);
  const meta = await sharp(out.buffer).metadata();
  const checks = {
    under1MB: out.bytes < 1_000_000,
    webp: meta.format === "webp",
    longEdge: Math.max(out.width, out.height) <= 1600,
    noUpscale: Math.max(out.width, out.height) <= Math.max(c.w, c.h),
    noExif: !meta.exif && !meta.icc && !meta.xmp,
    orientation: c.orientation === 6 ? out.height > out.width : true,
  };
  const ok = Object.values(checks).every(Boolean);
  failed ||= !ok;
  console.log(
    `${ok ? "PASS" : "FAIL"} ${c.name}: ${(input.length / 1024).toFixed(0)} KB -> ${(out.bytes / 1024).toFixed(0)} KB, ` +
      `${out.width}x${out.height}, q=${out.quality}, ${ms} ms`,
    ok ? "" : checks,
  );
}

try {
  await reencodeWeldImage(Buffer.from("definitely not an image"));
  console.log("FAIL non-image accepted");
  failed = true;
} catch (e) {
  console.log(`PASS non-image rejected (${e.kind})`);
}

process.exit(failed ? 1 : 0);

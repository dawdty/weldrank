// Tests for autoWeldTitle: node src/app/upload/_lib/verify-auto-title.mjs
// (Node >= 22.18 strips the TypeScript types of the imported .ts file.)
import assert from "node:assert/strict";
import { autoWeldTitle } from "./auto-title.ts";

const cases = [
  [["butt", "tig", "stainless"], "TIG butt weld on stainless"],
  [["fillet"], "Fillet weld"],
  [["mig"], "MIG weld"],
  [["steel"], "Weld on steel"],
  [[], "Untitled weld"],
  [["fillet", "flux-core", "steel"], "Flux-core fillet weld on steel"],
  [["lap", "stick"], "Stick lap weld"],
  [["tee", "aluminum"], "Tee weld on aluminum"],
  [["spot"], "Spot weld"],
  // unknown tags are ignored
  [["rusty", "butt", "blurry", "tig"], "TIG butt weld"],
  [["laser", "titanium"], "Untitled weld"],
  [["corner", "underwater", "stainless"], "Corner weld on stainless"],
];

let failed = 0;
for (const [tags, expected] of cases) {
  const got = autoWeldTitle(tags);
  try {
    assert.equal(got, expected);
    assert.ok(got.length >= 1 && got.length <= 80);
    console.log(`ok   ${JSON.stringify(tags)} → "${got}"`);
  } catch {
    failed++;
    console.log(`FAIL ${JSON.stringify(tags)} → "${got}" (expected "${expected}")`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} passed`);
process.exit(failed ? 1 : 0);

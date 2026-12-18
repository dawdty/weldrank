/**
 * Builds a weld title from SigLIP tags when the uploader leaves it blank.
 * Pure (no imports) so it can be tested directly with node.
 *
 * Shape: "[Process] [joint] weld[ on material]", first letter capitalised.
 *   [butt, tig, stainless] → "TIG butt weld on stainless"
 *   [fillet] → "Fillet weld",  [steel] → "Weld on steel",  [] → "Untitled weld"
 * The first known tag of each group wins; unknown tags are ignored.
 */

const TITLE_MAX = 80;

const PROCESSES: Record<string, string> = {
  tig: "TIG",
  mig: "MIG",
  stick: "Stick",
  "flux-core": "Flux-core",
  spot: "Spot",
};

const JOINTS = new Set(["fillet", "butt", "lap", "corner", "edge", "tee", "plug"]);
const MATERIALS = new Set(["steel", "stainless", "aluminum"]);

export function autoWeldTitle(tags: string[]): string {
  const labels = tags.map((t) => t.trim().toLowerCase());
  const processTag = labels.find((t) => t in PROCESSES);
  const joint = labels.find((t) => JOINTS.has(t));
  const material = labels.find((t) => MATERIALS.has(t));

  if (!processTag && !joint && !material) return "Untitled weld";

  const head = [processTag ? PROCESSES[processTag] : null, joint, "weld"].filter(Boolean).join(" ");
  const title = material ? `${head} on ${material}` : head;
  return (title.charAt(0).toUpperCase() + title.slice(1)).slice(0, TITLE_MAX);
}

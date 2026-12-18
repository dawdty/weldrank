/**
 * Rank-position tint for ranking tiles: gold (#1) → silver (#2) → bronze (#3) → bronze fading
 * toward the card colour for everyone below. Tied to the weld's true leaderboard rank (not its
 * display position), so rank 1 is always gold whichever way the list is sorted.
 *
 * All mixing happens in oklch. Fill strength is capped so text on the tinted area keeps
 * ≥ 4.5:1 contrast in the (dark) Solar Dusk theme: at the 10% cap the worst cases are
 * muted-foreground 5.0:1 and primary 4.5:1 on gold/silver (card-foreground stays > 11:1).
 */

const GOLD = "oklch(0.80 0.14 85)";
const SILVER = "oklch(0.80 0.01 250)";
const BRONZE = "oklch(0.62 0.11 55)";

/** Max share of the tier colour in the fill behind text (see contrast note above). */
// Dark, hue-carrying fills (L≈0.32–0.34) so muted text (L 0.72) keeps ≥4.5:1 while the tier colour is obvious.
const FILL_GOLD = "oklch(0.34 0.075 85)";
const FILL_SILVER = "oklch(0.34 0.012 250)";
const FILL_BRONZE = "oklch(0.32 0.07 50)";
/** Where the tail ends: darker than --card (L 0.27) — "progressively darker". */
const FILL_FLOOR = "oklch(0.19 0.004 56)";
const RING_MAX = 85;

export type RankTint = {
  /** The tier colour after fading (a CSS colour). */
  accent: string;
  /** Background for the tile: a subtle bottom-up gradient over var(--card). */
  fill: string;
  /** Ring/outline colour. */
  ring: string;
  /** 0–1: how much of the tier colour is left (1 for the podium). */
  strength: number;
};

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Fade for ranks ≥ 4: log-scaled so the first pages stay visibly bronze and the tail fades out,
 * instead of a linear ramp that would leave page 1 almost uniform on large boards.
 */
function fade(rank: number, total: number) {
  if (rank <= 3) return 1;
  const span = Math.max(total, rank) - 2; // ranks 3..total map to log(1)..log(span)
  if (span <= 1) return 1;
  return Math.max(0, 1 - Math.log(rank - 2) / Math.log(span)) * 0.85;
}

export function rankTint(rank: number, total: number): RankTint {
  const tier = rank === 1 ? GOLD : rank === 2 ? SILVER : BRONZE;
  const base = rank === 1 ? FILL_GOLD : rank === 2 ? FILL_SILVER : FILL_BRONZE;
  const strength = fade(rank, total);
  const pct = round(strength * 100);
  const accent = strength >= 1 ? tier : `color-mix(in oklch, ${tier} ${pct}%, var(--card))`;
  // Ranks 4+ slide from bronze toward a floor darker than the card.
  const solid = strength >= 1 ? base : `color-mix(in oklch, ${FILL_BRONZE} ${pct}%, ${FILL_FLOOR})`;
  return {
    accent,
    fill: `linear-gradient(to top, ${solid}, color-mix(in oklch, ${solid} 70%, var(--card)))`,
    ring: `color-mix(in oklch, ${tier} ${round(RING_MAX * Math.max(strength, 0.15))}%, transparent)`,
    strength,
  };
}

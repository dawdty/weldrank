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
const FILL_MAX = 10;
/** Share at the top of the text area (the gradient rises from the bottom). */
const FILL_MIN = 3;
/** Ring is decorative (no text on it), so it can be much stronger. */
const RING_MAX = 70;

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
  const strength = fade(rank, total);
  const pct = round(strength * 100);
  const accent = strength >= 1 ? tier : `color-mix(in oklch, ${tier} ${pct}%, var(--card))`;
  const bottom = round(FILL_MAX * strength);
  const top = round(FILL_MIN * strength);
  return {
    accent,
    fill: `linear-gradient(to top, color-mix(in oklch, ${accent} ${bottom}%, var(--card)), color-mix(in oklch, ${accent} ${top}%, var(--card)) 70%)`,
    ring: `color-mix(in oklch, ${tier} ${round(RING_MAX * strength)}%, transparent)`,
    strength,
  };
}

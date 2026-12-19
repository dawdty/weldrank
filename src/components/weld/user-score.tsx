import { formatScore } from "@/lib/welds";
import { cn } from "@/lib/utils";

export const USER_SCORE_LABEL = "This week's score: sum of this week's weld scores";
export const CUMULATIVE_SCORE_LABEL = "All-time score: every finished week's score added up";

/** The weekly-score orange. Always orange (sign carries the direction). */
export const WEEKLY_ORANGE = "oklch(0.76 0.17 55)";

/**
 * This week's score shown right after a handle: "· +248" in an orange pill.
 * Works on server and client.
 */
export function UserScore({
  score,
  className,
  separator = true,
}: {
  score: number;
  className?: string;
  /** Lead with a muted "·" (default true). */
  separator?: boolean;
}) {
  const r = Math.round(score);
  return (
    <span
      title={USER_SCORE_LABEL}
      className={cn(
        "relative z-10 inline-flex shrink-0 items-center gap-1 font-mono text-[11px] leading-none font-medium whitespace-nowrap tabular-nums",
        className,
      )}
    >
      {separator && (
        <span aria-hidden className="text-muted-foreground/60">
          ·
        </span>
      )}
      <span className="sr-only">, this week&apos;s score </span>
      <span
        className="rounded-full px-1.5 py-0.5 font-semibold"
        style={{
          color: WEEKLY_ORANGE,
          background: `color-mix(in oklch, ${WEEKLY_ORANGE} 16%, transparent)`,
          boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${WEEKLY_ORANGE} 40%, transparent)`,
        }}
      >
        {formatScore(r)}
      </span>
    </span>
  );
}

/** All-time (cumulative) score: a grey pill matching the weekly one. Always grey. */
export function CumulativeScore({ score, className }: { score: number; className?: string }) {
  const r = Math.round(score);
  return (
    <span
      title={CUMULATIVE_SCORE_LABEL}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-none font-semibold whitespace-nowrap text-muted-foreground tabular-nums ring-1 ring-foreground/15 ring-inset",
        className,
      )}
    >
      <span className="sr-only">All-time score </span>
      {formatScore(r)}
    </span>
  );
}

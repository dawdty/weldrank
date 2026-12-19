import { formatScore } from "@/lib/welds";
import { cn } from "@/lib/utils";

export const USER_SCORE_LABEL = "Cumulative score: every finished week's score added up";
export const WEEKLY_SCORE_LABEL = "This week's score: sum of this week's weld scores";

/** The cumulative-score orange. Always orange (sign carries the direction). */
export const CUMULATIVE_ORANGE = "oklch(0.76 0.17 55)";

/**
 * Compact cumulative score shown right after a handle: "· +248" in an orange pill.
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
      <span className="sr-only">, cumulative score </span>
      <span
        className="rounded-full px-1.5 py-0.5 font-semibold"
        style={{
          color: CUMULATIVE_ORANGE,
          background: `color-mix(in oklch, ${CUMULATIVE_ORANGE} 16%, transparent)`,
          boxShadow: `inset 0 0 0 1px color-mix(in oklch, ${CUMULATIVE_ORANGE} 40%, transparent)`,
        }}
      >
        {formatScore(r)}
      </span>
    </span>
  );
}

/** This week's score, plain: primary / destructive / muted by sign. */
export function WeeklyScore({ score, className }: { score: number; className?: string }) {
  const r = Math.round(score);
  return (
    <span
      title={WEEKLY_SCORE_LABEL}
      className={cn(
        "font-mono tabular-nums",
        r > 0 ? "text-foreground" : r < 0 ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      <span className="sr-only">This week&apos;s score </span>
      {formatScore(r)}
    </span>
  );
}

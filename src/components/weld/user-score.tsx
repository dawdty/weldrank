import { formatScore } from "@/lib/welds";
import { cn } from "@/lib/utils";

export const USER_SCORE_LABEL = "Weldrank score: sum of their weld scores";

/**
 * Compact Weldrank score shown right after a handle: "· +248". Positive = primary,
 * negative = destructive, zero = muted. Works on server and client.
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
  const text = formatScore(r);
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
      <span className="sr-only">, Weldrank score </span>
      <span
        className={cn(r > 0 ? "text-primary" : r < 0 ? "text-destructive" : "text-muted-foreground")}
      >
        {text}
      </span>
    </span>
  );
}

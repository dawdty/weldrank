import { cn } from "@/lib/utils";

/** Live "n / max" counter. Turns amber near the limit and red past it (or under min). */
export function CharCounter({ id, count, max, min = 0 }: { id?: string; count: number; max: number; min?: number }) {
  const over = count > max;
  const near = !over && count >= max * 0.9;
  const under = count > 0 && count < min;
  return (
    <span
      id={id}
      className={cn(
        "font-mono text-[11px] text-muted-foreground tabular-nums",
        near && "text-primary",
        (over || under) && "text-destructive",
      )}
    >
      {count.toLocaleString("en-US")}/{max.toLocaleString("en-US")}
      <span className="sr-only"> characters</span>
    </span>
  );
}

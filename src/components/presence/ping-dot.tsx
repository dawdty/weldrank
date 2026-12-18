import { cn } from "@/lib/utils";

/** The live-presence green, shared by the header badge and the map. */
export const ONLINE_GREEN = "oklch(0.78 0.19 150)";

export function PingDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative flex size-2", className)} aria-hidden>
      <span className="absolute inline-flex size-full animate-ping rounded-full opacity-75" style={{ background: ONLINE_GREEN }} />
      <span className="relative inline-flex size-2 rounded-full" style={{ background: ONLINE_GREEN }} />
    </span>
  );
}

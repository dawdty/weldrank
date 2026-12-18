"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePresence } from "./presence-provider";
import { PingDot } from "./ping-dot";

export function ActiveUsersBadge() {
  const { ready, count } = usePresence();
  const label = `${count} ${count === 1 ? "person" : "people"} on Weldrank right now`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className="ml-1 inline-flex h-7 items-center gap-2 rounded-full border bg-card/60 px-2.5 text-xs font-medium tabular-nums"
            aria-label={ready ? label : "Counting active users"}
          />
        }
      >
        <PingDot />
        {ready ? count : "–"}
        <span className="hidden text-muted-foreground sm:inline">online</span>
      </TooltipTrigger>
      <TooltipContent>{ready ? label : "Connecting…"}</TooltipContent>
    </Tooltip>
  );
}

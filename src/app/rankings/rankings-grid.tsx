"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WeldCard } from "@/components/weld/weld-card";
import { formatScore } from "@/lib/welds";
import { rankTint } from "@/components/rankings/rank-tint";
import { XIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { WeldWithMeta } from "@/lib/types";

export type RankedWeld = { weld: WeldWithMeta; rank: number };

/**
 * Ranking grid. Clicking a tile opens it in a dialog with comments shown
 * immediately, and mirrors the URL to /weld/[id] (shareable; a refresh lands on
 * the full detail page). Back button closes the dialog.
 */
export function RankingsGrid({ items, total }: { items: RankedWeld[]; total: number }) {
  const [active, setActive] = useState<RankedWeld | null>(null);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const pushedUrl = useRef(false);

  const openWeld = useCallback((item: RankedWeld) => {
    setActive(item);
    window.history.pushState(null, "", `/weld/${item.weld.id}`);
    pushedUrl.current = true;
  }, []);

  const close = useCallback(() => {
    setActive(null);
    if (pushedUrl.current) {
      pushedUrl.current = false;
      window.history.back();
    }
  }, []);

  useEffect(() => {
    function onPopState() {
      if (!pushedUrl.current) return;
      pushedUrl.current = false;
      setActive(null);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return (
    <>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.filter((item) => !removed.has(item.weld.id)).map((item, i) => (
          <li key={item.weld.id}>
            <WeldCard
              weld={item.weld}
              rank={item.rank}
              tint={rankTint(item.rank, total)}
              variant="ranking"
              commentsMode="none"
              priority={i < 4}
              onSelect={() => openWeld(item)}
              className="h-full"
            />
          </li>
        ))}
      </ul>

      <Dialog
        open={active !== null}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-h-[92dvh] gap-2 overflow-y-auto bg-transparent p-0 ring-0 sm:max-w-2xl"
        >
          <div className="flex justify-end">
            <DialogClose className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "shadow-md")}>
              <XIcon aria-hidden />
              Close
            </DialogClose>
          </div>
          {active && (
            <>
              <DialogTitle className="sr-only">{active.weld.title}</DialogTitle>
              <DialogDescription className="sr-only">
                Rank {active.rank}, score {formatScore(active.weld.score)}, by @{active.weld.username}
              </DialogDescription>
              <WeldCard
                key={active.weld.id}
                weld={active.weld}
                rank={active.rank}
                variant="detail"
                commentsMode="expanded"
                priority
                onAdminDeleted={() => {
                  const id = active.weld.id;
                  setRemoved((prev) => new Set(prev).add(id));
                  close();
                }}
              />
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

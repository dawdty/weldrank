"use client";

import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

/** Floating "+N" / "−N" chip shown over a card after a vote. Decorative: the result is announced via aria-live. */
export function ScoreDelta({ delta, reduce }: { delta: number | null; reduce: boolean }) {
  return (
    <AnimatePresence>
      {delta !== null && (
        <motion.span
          key="delta"
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-3 left-1/2 max-sm:top-12 max-sm:px-2.5 max-sm:text-base z-20 -translate-x-1/2 rounded-full border px-3 py-1 font-mono text-lg font-bold tabular-nums shadow-lg backdrop-blur",
            delta >= 0
              ? "border-primary/60 bg-primary/90 text-primary-foreground"
              : "border-border bg-background/85 text-muted-foreground",
          )}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.7 }}
          animate={reduce ? { opacity: 1 } : { opacity: 1, y: delta >= 0 ? -6 : 6, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: "spring", stiffness: 420, damping: 22 }}
        >
          {delta >= 0 ? "+" : "−"}
          {Math.abs(delta)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

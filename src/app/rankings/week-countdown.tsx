"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Flame, Timer } from "lucide-react";
import { cn } from "@/lib/utils";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function subscribeClock(onTick: () => void) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}

/** Current time to the second; null during SSR/hydration so server and client markup match. */
function useNow() {
  return useSyncExternalStore(
    subscribeClock,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => null,
  );
}

/** One digit that rolls up when it changes. */
function Digit({ value, reduce }: { value: string; reduce: boolean }) {
  return (
    <span className="relative inline-flex h-[1.2em] w-[0.68em] justify-center overflow-hidden">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="absolute inset-0 flex items-center justify-center"
          initial={reduce ? { opacity: 0 } : { y: "-100%", opacity: 0, filter: "blur(2px)" }}
          animate={reduce ? { opacity: 1 } : { y: "0%", opacity: 1, filter: "blur(0px)" }}
          exit={reduce ? { opacity: 0 } : { y: "100%", opacity: 0, filter: "blur(2px)" }}
          transition={{ type: "spring", stiffness: 420, damping: 30 }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function Unit({ value, label, reduce, hot }: { value: number; label: string; reduce: boolean; hot: boolean }) {
  const text = String(value).padStart(2, "0");
  return (
    <div className="flex flex-col items-center gap-1">
      <div
        className={cn(
          "flex rounded-lg bg-background/70 px-2 py-1 font-mono text-2xl font-bold tabular-nums ring-1 transition-colors sm:text-3xl",
          hot ? "text-primary ring-primary/50 shadow-[0_0_18px_-4px_var(--primary)]" : "ring-foreground/10",
        )}
      >
        {text.split("").map((d, i) => (
          <Digit key={i} value={d} reduce={reduce} />
        ))}
      </div>
      <span className="text-[10px] font-medium tracking-widest text-muted-foreground uppercase">{label}</span>
    </div>
  );
}

/**
 * Countdown to the weekly reset (Saturday 23:59 New York time, from weekly_reset_state).
 * At zero it shows a tallying state and refreshes the page until the server has rolled over.
 */
export function WeekCountdown({ endsAt }: { endsAt: string }) {
  const router = useRouter();
  const reduce = useReducedMotion() ?? false;
  const now = useNow();
  const end = new Date(endsAt).getTime();
  const left = now == null ? null : Math.max(0, end - now);
  const expired = left === 0;

  // After the deadline the reset runs within a minute: refresh until the server sends a new endsAt.
  useEffect(() => {
    if (!expired) return;
    const id = setInterval(() => router.refresh(), 10_000);
    const first = setTimeout(() => router.refresh(), 3_000);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [expired, router]);

  const s = left == null ? 0 : Math.floor(left / 1000);
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const lastHour = left != null && left < 60 * 60 * 1000;
  const elapsed = left == null ? 0 : Math.min(1, Math.max(0, 1 - left / WEEK_MS));

  const deadline = new Date(endsAt).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

  return (
    <section
      aria-label="Time left this week"
      className="relative overflow-hidden rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10"
    >
      {/* Week progress, glowing at the leading edge like a weld bead. */}
      <div className="absolute inset-x-0 bottom-0 h-1 bg-muted" aria-hidden>
        <motion.div
          className="relative h-full bg-primary"
          initial={false}
          animate={{ width: `${elapsed * 100}%` }}
          transition={{ duration: reduce ? 0 : 0.8, ease: "easeOut" }}
        >
          {!reduce && !expired && (
            <motion.span
              className="absolute top-1/2 right-0 size-2.5 -translate-y-1/2 translate-x-1/2 rounded-full bg-primary"
              style={{ boxShadow: "0 0 12px 3px var(--primary)" }}
              animate={{ opacity: [0.6, 1, 0.6], scale: [0.85, 1.15, 0.85] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
        </motion.div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex items-center gap-2.5">
          <motion.span
            className={cn(
              "flex size-9 items-center justify-center rounded-lg ring-1",
              lastHour ? "bg-primary/15 text-primary ring-primary/40" : "bg-muted text-muted-foreground ring-foreground/10",
            )}
            animate={lastHour && !reduce ? { rotate: [0, -8, 8, 0] } : { rotate: 0 }}
            transition={lastHour ? { duration: 0.6, repeat: Infinity, repeatDelay: 1.4 } : undefined}
            aria-hidden
          >
            {lastHour ? <Flame className="size-4.5" /> : <Timer className="size-4.5" />}
          </motion.span>
          <div>
            <p className="font-heading text-sm font-semibold">{expired ? "Week over" : "Week ends in"}</p>
            <p className="text-xs text-muted-foreground">
              {expired ? "Tallying scores and clearing the board…" : `${deadline} · scores bank, board clears`}
            </p>
          </div>
        </div>

        <div role="timer" aria-live="off" className="flex items-start gap-1.5 pb-1 sm:gap-2">
          {left == null ? (
            <div className="h-14 w-60 animate-pulse rounded-lg bg-muted" aria-hidden />
          ) : (
            <>
              <span className="sr-only">
                {days} days {hours} hours {minutes} minutes {seconds} seconds left
              </span>
              <div aria-hidden className="flex items-start gap-1.5 sm:gap-2">
                <Unit value={days} label="days" reduce={reduce} hot={lastHour} />
                <Colon />
                <Unit value={hours} label="hrs" reduce={reduce} hot={lastHour} />
                <Colon />
                <Unit value={minutes} label="min" reduce={reduce} hot={lastHour} />
                <Colon />
                <Unit value={seconds} label="sec" reduce={reduce} hot={lastHour} />
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Colon() {
  return <span className="pt-1.5 font-mono text-2xl font-bold text-muted-foreground/50 sm:text-3xl">:</span>;
}

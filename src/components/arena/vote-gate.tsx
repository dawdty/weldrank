"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from "motion/react";
import { ArrowRight, Flame, Lock, Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VOTES_REQUIRED_TO_UPLOAD } from "@/lib/types";

const STORAGE_KEY = "welderrank:vote-gate-dismissed";
const CHANGE_EVENT = "welderrank:vote-gate-change";
const PANEL_ID = "vote-gate-panel";
const TRACK_ID = "vote-gate-track";

/* ---------- dismissal store (localStorage, hydration-safe) ---------- */

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** `null` until hydrated (server render / first client render). */
export function useGateDismissed(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, readDismissed, () => null);
}

function dismissGate() {
  try {
    window.localStorage.setItem(STORAGE_KEY, "1");
  } catch {
    // Private mode etc. — the event below still updates this tab.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Whether the intro dialog is open; the arena pauses keyboard voting meanwhile. */
export function isGateDialogOpen(unlocked: boolean, dismissed: boolean | null) {
  return !unlocked && dismissed === false;
}

/* ---------- component ---------- */

type VoteGateProps = {
  /** Signed-out users are sent to sign up / sign in from the unlocked button. */
  signedIn: boolean;
  /** Optimistic count (includes the in-flight vote). */
  count: number;
  /** Server-confirmed count ≥ required. */
  unlocked: boolean;
  dismissed: boolean | null;
};

/** Intro dialog → bottom progress bar → "Rank your weld" button. Anonymous votes count too. */
export function VoteGate({ signedIn, count, unlocked, dismissed }: VoteGateProps) {
  const reduce = useReducedMotion() ?? false;

  if (dismissed === null) return null;

  const dialogOpen = !unlocked && !dismissed;
  const clamped = Math.min(count, VOTES_REQUIRED_TO_UPLOAD);

  const morph: Transition = reduce
    ? { duration: 0 }
    : { type: "spring", stiffness: 240, damping: 30, mass: 0.9 };

  return (
    <LayoutGroup id="vote-gate">
      <AnimatePresence>
        {dialogOpen && (
          <motion.div
            key="overlay"
            aria-hidden
            className="fixed inset-0 z-50 bg-background/60 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.35 } }}
            onClick={dismissGate}
          />
        )}
      </AnimatePresence>

      {dialogOpen ? (
        <GateDialog signedIn={signedIn} count={clamped} morph={morph} reduce={reduce} />
      ) : (
        <GateBar signedIn={signedIn} count={clamped} unlocked={unlocked} morph={morph} reduce={reduce} />
      )}
    </LayoutGroup>
  );
}

/* ---------- dialog ---------- */

function GateDialog({
  signedIn,
  count,
  morph,
  reduce,
}: {
  signedIn: boolean;
  count: number;
  morph: Transition;
  reduce: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    buttonRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismissGate();
      } else if (e.key === "Tab") {
        // Single focusable control: keep focus inside the dialog.
        e.preventDefault();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <motion.div
      layoutId={PANEL_ID}
      transition={morph}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vote-gate-title"
      aria-describedby="vote-gate-desc"
      className="fixed inset-0 z-50 m-auto h-fit w-[min(28rem,calc(100%-2rem))] overflow-hidden border border-border bg-popover text-popover-foreground shadow-2xl"
      style={{ borderRadius: 14 }}
      initial={reduce ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
    >
      <motion.div
        layout="position"
        className="flex flex-col gap-4 p-6"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1, transition: { delay: reduce ? 0 : 0.1 } }}
      >
        <div className="flex size-11 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Lock className="size-5" aria-hidden />
        </div>
        <div className="space-y-2">
          <h2 id="vote-gate-title" className="font-heading text-xl leading-tight font-semibold">
            Vote on {VOTES_REQUIRED_TO_UPLOAD} welds to unlock uploading
          </h2>
          <p id="vote-gate-desc" className="text-sm leading-relaxed text-muted-foreground">
            Your votes calibrate the rankings. Pick the better weld in each matchup — click a card or press{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs">←</kbd>{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs">→</kbd>. Once you&apos;ve
            judged {VOTES_REQUIRED_TO_UPLOAD}, you can rank your own.
          </p>
          {!signedIn && (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your votes count right away — no account needed. Uploading needs a free account; your progress
              carries over when you sign up.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between font-mono text-xs text-muted-foreground tabular-nums">
            <span>Progress</span>
            <span>
              {count} / {VOTES_REQUIRED_TO_UPLOAD}
            </span>
          </div>
          <ProgressTrack count={count} reduce={reduce} morph={morph} />
        </div>

        <button
          ref={buttonRef}
          type="button"
          onClick={dismissGate}
          className={cn(buttonVariants({ size: "lg" }), "mt-1 h-10 w-full text-sm")}
        >
          Start voting
          <ArrowRight aria-hidden />
        </button>
      </motion.div>
    </motion.div>
  );
}

/* ---------- bottom bar / unlocked button ---------- */

function GateBar({
  signedIn,
  count,
  unlocked,
  morph,
  reduce,
}: {
  signedIn: boolean;
  count: number;
  unlocked: boolean;
  morph: Transition;
  reduce: boolean;
}) {
  // Users who arrive unlocked go straight to the button; users who unlock here
  // see the full bar celebrate first, then it transforms into the button.
  const [initiallyUnlocked] = useState(unlocked);
  const [showButton, setShowButton] = useState(unlocked);
  const celebrating = unlocked && !showButton;
  const asButton = unlocked && showButton;

  useEffect(() => {
    if (!unlocked || showButton) return;
    const t = window.setTimeout(() => setShowButton(true), reduce ? 0 : 1400);
    return () => window.clearTimeout(t);
  }, [unlocked, showButton, reduce]);

  const glow = "color-mix(in oklch, var(--primary) 55%, transparent)";
  const noGlow = "color-mix(in oklch, var(--primary) 0%, transparent)";

  return (
    <motion.div
      layoutId={PANEL_ID}
      layout
      transition={morph}
      initial={reduce ? false : { opacity: 0, y: 24 }}
      animate={
        celebrating && !reduce
          ? {
              opacity: 1,
              y: 0,
              boxShadow: [`0 0 0 0 ${noGlow}`, `0 0 36px 6px ${glow}`, `0 0 14px 2px ${glow}`],
              transition: { boxShadow: { duration: 1.2, ease: "easeOut" } },
            }
          : { opacity: 1, y: 0, boxShadow: `0 10px 30px -10px ${noGlow}` }
      }
      className={cn(
        "fixed inset-x-0 bottom-4 z-40 mx-auto overflow-hidden border bg-card/95 text-card-foreground shadow-lg backdrop-blur supports-backdrop-filter:bg-card/80",
        asButton ? "w-fit border-primary/60" : "w-[min(36rem,calc(100%-2rem))] border-border",
        celebrating && "border-primary",
      )}
      style={{ borderRadius: asButton ? 999 : 14 }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {asButton ? (
          <motion.div
            key="button"
            layout="position"
            className={cn("flex items-center gap-1", !signedIn && "pr-3")}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: reduce ? 0 : 0.15 } }}
            exit={{ opacity: 0 }}
          >
            <Link
              href={signedIn ? "/upload" : "/signup?next=/upload"}
              className={cn(
                buttonVariants({ size: "lg" }),
                "h-11 rounded-full px-5 text-sm font-semibold",
                !reduce && !initiallyUnlocked && "animate-pulse [animation-iteration-count:3]",
              )}
            >
              <Flame aria-hidden />
              Rank your weld
              <ArrowRight aria-hidden />
            </Link>
            {!signedIn && (
              <Link
                href="/login?next=/upload"
                className="rounded-sm px-2 text-xs whitespace-nowrap text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="hidden sm:inline">Already have an account? </span>Sign in
              </Link>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="bar"
            layout="position"
            className="flex items-center gap-3 px-4 py-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: reduce ? 0 : 0.2 } }}
            exit={{ opacity: 0 }}
          >
            {celebrating ? (
              <Sparkles className="size-4 shrink-0 text-primary" aria-hidden />
            ) : (
              <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            )}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className={cn("truncate font-medium", celebrating && "text-primary")}>
                  {celebrating ? "Uploading unlocked!" : "Vote to unlock uploading"}
                </span>
                <span className="font-mono text-muted-foreground tabular-nums" aria-hidden>
                  {count} / {VOTES_REQUIRED_TO_UPLOAD} votes
                </span>
              </div>
              <ProgressTrack count={count} reduce={reduce} morph={morph} glow={celebrating} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <span className="sr-only" aria-live="polite">
        {unlocked && !initiallyUnlocked ? "Uploading unlocked. Rank your weld." : ""}
      </span>
    </motion.div>
  );
}

function ProgressTrack({
  count,
  reduce,
  morph,
  glow = false,
}: {
  count: number;
  reduce: boolean;
  morph: Transition;
  glow?: boolean;
}) {
  const pct = (count / VOTES_REQUIRED_TO_UPLOAD) * 100;
  return (
    <motion.div
      layoutId={TRACK_ID}
      transition={morph}
      role="progressbar"
      aria-label="Votes toward unlocking uploads"
      aria-valuemin={0}
      aria-valuemax={VOTES_REQUIRED_TO_UPLOAD}
      aria-valuenow={count}
      aria-valuetext={`${count} of ${VOTES_REQUIRED_TO_UPLOAD} votes`}
      className="relative h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <motion.div
        className={cn(
          "absolute inset-y-0 left-0 rounded-full bg-primary",
          glow && "shadow-[0_0_12px_var(--primary)]",
        )}
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 180, damping: 18 }}
      />
      <div className="pointer-events-none absolute inset-0 flex" aria-hidden>
        {Array.from({ length: VOTES_REQUIRED_TO_UPLOAD }, (_, i) => (
          <div key={i} className="flex-1 border-r border-background/40 last:border-r-0" />
        ))}
      </div>
    </motion.div>
  );
}

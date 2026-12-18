"use client";

import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { SkipForward } from "lucide-react";
import { WeldCard } from "@/components/weld/weld-card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { formatScore, weldImageUrl } from "@/lib/welds";
import type { CastVoteResult, WeldWithMeta } from "@/lib/types";
import { useVoteProgress } from "@/hooks/use-vote-progress";
import { VoteGate, isGateDialogOpen, useGateDismissed } from "@/components/arena/vote-gate";
import { ScoreDelta } from "@/components/arena/score-delta";
import { ArenaEmpty, ArenaError, ArenaSkeleton } from "@/components/arena/arena-states";
import { BANNED_MESSAGE } from "@/lib/banned";
import { cn } from "@/lib/utils";

export type Pair = [WeldWithMeta, WeldWithMeta];

/** Client-side spacing between votes; the server rejects anything closer than 400 ms. */
const MIN_VOTE_GAP_MS = 400;
const RESULT_HOLD_MS = 1100;
const RESULT_HOLD_REDUCED_MS = 600;
const SEEN_LIMIT = 24;
const QUEUE_TARGET = 2;

type Status = "loading" | "ready" | "voting" | "result" | "empty" | "error";
type Result = { winnerId: string; loserId: string; deltas: Record<string, number> };
type VoteResponse =
  | { kind: "ok"; data: CastVoteResult }
  | { kind: "rate_limited" }
  | { kind: "error"; message: string };

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function toPair(rows: unknown): Pair | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const [a, b] = rows as WeldWithMeta[];
  if (!a?.id || !b?.id || a.id === b.id) return null;
  return [a, b];
}

function preload(pair: Pair) {
  for (const w of pair) {
    const img = new Image();
    img.decoding = "async";
    img.src = weldImageUrl(w.image_path);
  }
}

async function postVote(winnerId: string, loserId: string): Promise<VoteResponse> {
  try {
    const res = await fetch("/api/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ winnerId, loserId }),
      cache: "no-store",
    });
    if (res.status === 429) return { kind: "rate_limited" };
    const body = (await res.json().catch(() => null)) as (CastVoteResult & { error?: string }) | null;
    if (res.status === 403 && body?.error === "banned") return { kind: "error", message: BANNED_MESSAGE };
    if (!res.ok || !body) {
      return {
        kind: "error",
        message: body?.error === "invalid_vote" ? "That matchup is no longer valid." : "Your vote didn't go through.",
      };
    }
    return { kind: "ok", data: body };
  } catch {
    return { kind: "error", message: "Network error — check your connection." };
  }
}

type ArenaProps = {
  initialPair: Pair | null;
  /** True when the server matchup query returned fewer than two welds. */
  initialEmpty: boolean;
  signedIn: boolean;
  initialVoteCount: number;
};

export function Arena({ initialPair, initialEmpty, signedIn, initialVoteCount }: ArenaProps) {
  const supabase = useMemo(() => createClient(), []);
  const reduce = useReducedMotion() ?? false;
  const progress = useVoteProgress(initialVoteCount);
  const gateDismissed = useGateDismissed();
  const paused = isGateDialogOpen(progress.unlocked, gateDismissed);

  const [pair, setPair] = useState<Pair | null>(initialPair);
  const [status, setStatus] = useState<Status>(initialPair ? "ready" : initialEmpty ? "empty" : "loading");
  const [result, setResult] = useState<Result | null>(null);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [announcement, setAnnouncement] = useState("");
  const [round, setRound] = useState(0);

  const queueRef = useRef<Pair[]>([]);
  const seenRef = useRef<string[]>(initialPair ? initialPair.map((w) => w.id) : []);
  const fetchingRef = useRef<Promise<Pair | null> | null>(null);
  const lastSentRef = useRef(0);
  const sectionRef = useRef<HTMLElement>(null);
  /** Set when a vote starts with focus inside the arena; the next pair then gets focus. */
  const restoreFocusRef = useRef(false);

  const markSeen = useCallback((p: Pair) => {
    seenRef.current = [...seenRef.current.filter((id) => id !== p[0].id && id !== p[1].id), p[0].id, p[1].id].slice(
      -SEEN_LIMIT,
    );
  }, []);

  const fetchPair = useCallback(async (): Promise<Pair | null> => {
    const exclude = [...seenRef.current, ...queueRef.current.flatMap((p) => [p[0].id, p[1].id])];
    const { data, error } = await supabase.rpc("get_matchup", { p_exclude: exclude });
    if (error) throw error;
    return toPair(data);
  }, [supabase]);

  /** Single-flight fetch so prefetch + advance never race for the same request. */
  const fetchOnce = useCallback(() => {
    if (!fetchingRef.current) {
      fetchingRef.current = fetchPair().finally(() => {
        fetchingRef.current = null;
      });
    }
    return fetchingRef.current;
  }, [fetchPair]);

  const prefetch = useCallback(async () => {
    while (queueRef.current.length < QUEUE_TARGET) {
      let next: Pair | null;
      try {
        next = await fetchOnce();
      } catch {
        return; // advance() will retry and surface errors
      }
      if (!next) return;
      queueRef.current.push(next);
      preload(next);
    }
  }, [fetchOnce]);

  const show = useCallback(
    (next: Pair) => {
      markSeen(next);
      setPair(next);
      setResult(null);
      setScores({});
      setRound((r) => r + 1);
      setStatus("ready");
      void prefetch();
    },
    [markSeen, prefetch],
  );

  const advance = useCallback(async () => {
    const queued = queueRef.current.shift();
    if (queued) return show(queued);
    try {
      const next = await fetchOnce();
      // A prefetch may have landed while we waited.
      const fresh = queueRef.current.shift() ?? next;
      if (fresh) show(fresh);
      else {
        setPair(null);
        setStatus("empty");
      }
    } catch {
      setStatus("error");
      toast.error("Couldn't load the next matchup.");
    }
  }, [fetchOnce, show]);

  // Initial load (if the server didn't provide a pair) and prefetch of the next pair.
  useEffect(() => {
    if (initialPair) void prefetch();
    else if (!initialEmpty) void advance();
  }, [initialPair, initialEmpty, prefetch, advance]);

  const vote = useCallback(
    async (side: 0 | 1) => {
      if (!pair || status !== "ready" || paused) return;
      const winner = pair[side];
      const loser = pair[side === 0 ? 1 : 0];
      restoreFocusRef.current = !!sectionRef.current?.contains(document.activeElement);
      setStatus("voting");
      progress.begin();

      const send = async () => {
        const wait = lastSentRef.current + MIN_VOTE_GAP_MS - Date.now();
        if (wait > 0) await sleep(wait);
        lastSentRef.current = Date.now();
        return postVote(winner.id, loser.id);
      };

      let res = await send();
      if (res.kind === "rate_limited") res = await send(); // quiet single retry after the gap
      if (res.kind !== "ok") {
        progress.rollback();
        setStatus("ready");
        toast.error(res.kind === "rate_limited" ? "Easy there — try that vote again." : res.message);
        return;
      }

      const { winner_score, loser_score, vote_count } = res.data;
      progress.commit(vote_count);

      const winnerDelta = Math.round(winner_score - winner.score);
      const loserDelta = Math.round(loser_score - loser.score);
      setResult({
        winnerId: winner.id,
        loserId: loser.id,
        deltas: { [winner.id]: winnerDelta, [loser.id]: loserDelta },
      });
      setStatus("result");
      setAnnouncement(
        `You picked “${winner.title}”. Its score rose to ${formatScore(winner_score)} (${formatScore(winnerDelta)}). ` +
          `“${loser.title}” is now ${formatScore(loser_score)}.`,
      );

      // Keep queued copies of these welds (and their authors' Weldrank scores) in sync.
      const authorDelta = (userId: string) =>
        (userId === winner.user_id ? winner_score - winner.score : 0) +
        (userId === loser.user_id ? loser_score - loser.score : 0);
      const patch = (w: WeldWithMeta): WeldWithMeta => {
        const d = authorDelta(w.user_id);
        const next = d ? { ...w, author_score: w.author_score + d } : w;
        return w.id === winner.id
          ? { ...next, score: winner_score }
          : w.id === loser.id
            ? { ...next, score: loser_score }
            : next;
      };
      queueRef.current = queueRef.current.map((p): Pair => [patch(p[0]), patch(p[1])]);

      const countUp = (id: string, from: number, to: number) => {
        if (reduce) {
          setScores((s) => ({ ...s, [id]: to }));
          return;
        }
        animate(from, to, {
          duration: 0.8,
          ease: [0.16, 1, 0.3, 1],
          onUpdate: (v) => setScores((s) => (Math.round(s[id] ?? NaN) === Math.round(v) ? s : { ...s, [id]: v })),
        });
      };
      countUp(winner.id, winner.score, winner_score);
      countUp(loser.id, loser.score, loser_score);

      await sleep(reduce ? RESULT_HOLD_REDUCED_MS : RESULT_HOLD_MS);
      await advance();
    },
    [pair, status, paused, progress, reduce, advance],
  );

  const skip = useCallback(() => {
    if (status !== "ready" || paused) return;
    restoreFocusRef.current = !!sectionRef.current?.contains(document.activeElement);
    setStatus("voting");
    setAnnouncement("Skipped. Loading a new matchup.");
    void advance();
  }, [status, paused, advance]);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      void vote(0);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      void vote(1);
    }
  });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // After a new pair renders, move focus to the left card if focus was in the arena before.
  useEffect(() => {
    if (!restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    sectionRef.current
      ?.querySelector<HTMLElement>(`[data-arena-round="${round}"][data-arena-slot="0"] [data-weld-select]`)
      ?.focus({ preventScroll: true });
  }, [round]);

  const retry = () => {
    setStatus("loading");
    void advance();
  };

  const busy = status !== "ready" || paused;

  return (
    <>
      {status === "empty" ? (
        <ArenaEmpty signedIn={signedIn} />
      ) : status === "error" && !pair ? (
        <ArenaError onRetry={retry} />
      ) : !pair ? (
        <ArenaSkeleton />
      ) : (
        <section
          ref={sectionRef}
          aria-label="Weld matchup"
          aria-busy={status === "voting"}
          className="flex flex-col gap-3 sm:gap-4"
        >
          {/*
            Always side by side so both welds are visible at once. Phone height budget (< sm), with
            V = 100dvh: site header 56 + page top (pt-3 12 + h1 28 + gap-3 12) 52 + card text
            (title ≤ 2 lines + byline/comment row) ~95 + skip row (gap 12 + 32) 44 + fixed vote bar
            (bottom-4 16 + bar ~56) 72 ≈ 319px, so the image box is aspect 3/4 of the column,
            capped at V − 21rem (336px; see weld-card.tsx). At 390 × 664: column 175 → image 233,
            total ≈ 552px. At 360 × 640: column 160 → image 213, total ≈ 532px.
            When a card's comments open on a phone it takes the full row (the narrow column is
            too tight for the thread) and pushes the other card down.
          */}
          <div className="group/arena relative flex flex-row flex-wrap items-stretch gap-2 sm:flex-nowrap sm:gap-4 md:gap-6">
            <AnimatePresence mode="popLayout" initial={false}>
              {pair.map((weld, i) => {
                const side = i as 0 | 1;
                const state = !result ? "idle" : result.winnerId === weld.id ? "won" : "lost";
                const shown = scores[weld.id];
                const displayWeld = shown === undefined ? weld : { ...weld, score: Math.round(shown) };
                return (
                  <motion.div
                    key={`${round}-${weld.id}`}
                    data-arena-round={round}
                    data-arena-slot={side}
                    className="relative min-w-0 flex-1 max-sm:has-[[data-comments-open]]:basis-full"
                    style={{ order: side === 0 ? 0 : 2 }}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, x: side === 0 ? -48 : 48, scale: 0.97 }}
                    animate={
                      reduce
                        ? { opacity: 1 }
                        : {
                            opacity: 1,
                            x: 0,
                            scale: state === "won" ? 1.02 : state === "lost" ? 0.98 : 1,
                          }
                    }
                    exit={
                      reduce
                        ? { opacity: 0, transition: { duration: 0.15 } }
                        : { opacity: 0, y: state === "won" ? -24 : 24, scale: 0.95, transition: { duration: 0.25 } }
                    }
                    transition={{ type: "spring", stiffness: 300, damping: 28 }}
                  >
                    <WeldCard
                      weld={displayWeld}
                      variant="arena"
                      commentsMode="collapsible"
                      state={state}
                      disabled={busy}
                      onSelect={() => void vote(side)}
                      selectLabel={`Pick ${side === 0 ? "left" : "right"} weld: “${weld.title}” (${side === 0 ? "←" : "→"})`}
                      priority
                      className="h-full"
                    />
                    <ScoreDelta delta={result ? (result.deltas[weld.id] ?? null) : null} reduce={reduce} />
                    <p className="mt-2 hidden items-center justify-center gap-1.5 text-xs text-muted-foreground md:flex">
                      <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono">
                        {side === 0 ? "←" : "→"}
                      </kbd>
                      to pick {side === 0 ? "left" : "right"}
                    </p>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            <div
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-y-0 left-1/2 z-10 flex -translate-x-1/2 items-center justify-center",
                // Phones: centre on the image box (half its height: column width × 2/3, or the dvh cap).
                "max-sm:inset-y-auto max-sm:top-[min(calc((100vw-2.5rem)/3),calc((100dvh-21rem)/2))] max-sm:-translate-y-1/2",
                "max-sm:group-has-[[data-comments-open]]/arena:hidden",
              )}
              style={{ order: 1 }}
            >
              <span className="rounded-full border border-border bg-background px-2 py-0.5 font-heading text-xs font-bold tracking-widest text-primary shadow-sm sm:px-3 sm:py-1 sm:text-sm">
                VS
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <Button variant="ghost" size="sm" onClick={skip} disabled={busy} aria-label="Skip this matchup">
              <SkipForward aria-hidden />
              Skip
            </Button>
          </div>
        </section>
      )}

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </p>

      <VoteGate
        signedIn={signedIn}
        count={progress.count}
        unlocked={progress.unlocked}
        dismissed={gateDismissed}
      />
    </>
  );
}

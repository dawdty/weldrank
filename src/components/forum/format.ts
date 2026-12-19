/** Shared forum constants + formatting helpers (safe on server and client). */

import { BANNED_MESSAGE } from "@/lib/banned";

export const THREAD_TITLE_MIN = 3;
export const THREAD_TITLE_MAX = 120;
/** Seconds between two new threads from one user (forum_threads_before_insert). */
export const THREAD_COOLDOWN_S = 30;
export const POST_BODY_MAX = 10_000;
export const THREADS_PER_PAGE = 25;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string) {
  return UUID_RE.test(value);
}

const STEPS: [string, number][] = [
  ["y", 31_536_000],
  ["mo", 2_592_000],
  ["w", 604_800],
  ["d", 86_400],
  ["h", 3_600],
  ["m", 60],
];

/** Compact relative time: "just now", "5m ago", "3h ago", "2d ago". */
export function timeAgo(iso: string, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return "just now";
  for (const [unit, size] of STEPS) {
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit} ago`;
  }
  return "1m ago";
}

/** Absolute timestamp for tooltips, e.g. "Dec 18, 2026, 3:04 PM". */
export function fullDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

/** Map a Supabase/PostgREST error from a forum insert to a friendly message. */
export function forumErrorMessage(
  error: { message?: string; code?: string } | null | undefined,
  kind: "thread" | "reply",
) {
  const msg = error?.message ?? "";
  if (msg === "banned") return BANNED_MESSAGE;
  if (/rate_limited/i.test(msg)) {
    return kind === "thread"
      ? `Slow down — you can start a new thread every ${THREAD_COOLDOWN_S} seconds.`
      : "Slow down — you can reply every 10 seconds.";
  }
  if (/invalid_title/i.test(msg)) return "That title doesn't meet the length rules (3–120 characters).";
  if (/invalid_body/i.test(msg)) return "That post is empty or too long (up to 10,000 characters).";
  if (/not_authenticated/i.test(msg)) return "Your session expired — sign in again to post.";
  if (error?.code === "23514" || /check constraint/i.test(msg)) {
    return kind === "thread"
      ? "That title or post doesn't meet the length rules."
      : "That reply doesn't meet the length rules.";
  }
  if (error?.code === "42501" || /row-level security|permission denied/i.test(msg)) {
    return "You need to be signed in to post.";
  }
  if (error?.code === "23503") {
    return kind === "thread" ? "That category doesn't exist." : "This thread no longer exists.";
  }
  return "Something went wrong. Please try again.";
}

"use client";

import { useCallback, useMemo, useState } from "react";
import { VOTES_REQUIRED_TO_UPLOAD } from "@/lib/types";

/**
 * Tracks the signed-in user's vote count toward the upload gate.
 *
 * - `initialCount` comes from the server (`public_profiles.vote_count`).
 * - `begin()` optimistically adds one in-flight vote.
 * - `commit(serverCount)` settles it with the `vote_count` returned by `cast_vote`.
 * - `rollback()` drops the in-flight vote when the RPC fails.
 */
export function useVoteProgress(initialCount: number) {
  const [confirmed, setConfirmed] = useState(initialCount);
  const [pending, setPending] = useState(0);

  const begin = useCallback(() => setPending((p) => p + 1), []);

  const commit = useCallback((serverCount: number) => {
    setPending((p) => Math.max(0, p - 1));
    // Never move backwards (out-of-order responses, other tabs).
    setConfirmed((c) => Math.max(c, serverCount));
  }, []);

  const rollback = useCallback(() => setPending((p) => Math.max(0, p - 1)), []);

  return useMemo(() => {
    const count = confirmed + pending;
    return {
      count,
      required: VOTES_REQUIRED_TO_UPLOAD,
      remaining: Math.max(0, VOTES_REQUIRED_TO_UPLOAD - count),
      /** Unlock is based on server-confirmed votes only. */
      unlocked: confirmed >= VOTES_REQUIRED_TO_UPLOAD,
      begin,
      commit,
      rollback,
    };
  }, [confirmed, pending, begin, commit, rollback]);
}

export type VoteProgress = ReturnType<typeof useVoteProgress>;

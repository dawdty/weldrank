"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, MessageSquare, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { UsernameLink } from "@/components/weld/username-link";
import { UserAvatar } from "@/components/profile/user-avatar";
import { AdminDeleteButton } from "@/components/admin/admin-delete-button";
import { useIsAdmin } from "@/components/admin/use-is-admin";
import { BANNED_MESSAGE, isBannedError } from "@/lib/banned";
import { createClient } from "@/lib/supabase/client";
import type { CommentVoteValue, CommentWithMeta } from "@/lib/types";
import { cn } from "@/lib/utils";
import { formatScore, relativeTime } from "./format";

const MAX_BODY = 1000;

type Viewer = { id: string } | null;

function sortComments(list: CommentWithMeta[]) {
  return [...list].sort(
    (a, b) => b.score - a.score || new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
}

export function CommentSection({
  weldId,
  className,
  onCountChange,
}: {
  weldId: string;
  className?: string;
  /** Called with the new total whenever comments are loaded, added or deleted. */
  onCountChange?: (count: number) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const isAdmin = useIsAdmin();
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [comments, setComments] = useState<CommentWithMeta[]>([]);
  const [myVotes, setMyVotes] = useState<Record<string, CommentVoteValue>>({});
  const [viewer, setViewer] = useState<Viewer>(null);
  const [loginHref, setLoginHref] = useState("/login");
  const [reloadKey, setReloadKey] = useState(0);
  const pendingVotes = useRef(new Set<string>());

  const onCountChangeRef = useRef(onCountChange);
  useEffect(() => {
    onCountChangeRef.current = onCountChange;
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: auth }, feed] = await Promise.all([
        supabase.auth.getUser(),
        supabase
          .from("comment_feed")
          .select("*")
          .eq("weld_id", weldId)
          .order("score", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(200),
      ]);
      if (cancelled) return;
      setLoginHref(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      if (feed.error) {
        setStatus("error");
        return;
      }
      const list = (feed.data ?? []) as CommentWithMeta[];
      const user = auth.user ? { id: auth.user.id } : null;
      let votes: Record<string, CommentVoteValue> = {};
      if (user && list.length > 0) {
        const { data } = await supabase
          .from("comment_votes")
          .select("comment_id, value")
          .eq("user_id", user.id)
          .in(
            "comment_id",
            list.map((c) => c.id),
          );
        votes = Object.fromEntries(
          ((data ?? []) as { comment_id: string; value: CommentVoteValue }[]).map((v) => [v.comment_id, v.value]),
        );
      }
      if (cancelled) return;
      setViewer(user);
      setComments(list);
      setMyVotes(votes);
      setStatus("ready");
    })().catch(() => {
      if (!cancelled) setStatus("error");
    });
    return () => {
      cancelled = true;
    };
  }, [supabase, weldId, reloadKey]);

  useEffect(() => {
    if (status === "ready") onCountChangeRef.current?.(comments.length);
  }, [status, comments.length]);

  const vote = useCallback(
    async (comment: CommentWithMeta, clicked: 1 | -1) => {
      if (!viewer) {
        toast("Sign in to vote on comments", {
          action: { label: "Sign in", onClick: () => window.location.assign(loginHref) },
        });
        return;
      }
      if (pendingVotes.current.has(comment.id)) return;
      const previous = myVotes[comment.id] ?? 0;
      const next: CommentVoteValue = previous === clicked ? 0 : clicked;
      const optimisticScore = comment.score - previous + next;

      pendingVotes.current.add(comment.id);
      setMyVotes((v) => ({ ...v, [comment.id]: next }));
      setComments((list) => list.map((c) => (c.id === comment.id ? { ...c, score: optimisticScore } : c)));

      const { data, error } = await supabase.rpc("vote_comment", { p_comment: comment.id, p_value: next });
      pendingVotes.current.delete(comment.id);
      if (error) {
        setMyVotes((v) => ({ ...v, [comment.id]: previous }));
        setComments((list) =>
          list.map((c) => (c.id === comment.id ? { ...c, score: c.score - next + previous } : c)),
        );
        toast.error("Couldn't save your vote", { description: isBannedError(error) ? BANNED_MESSAGE : error.message });
        return;
      }
      if (typeof data === "number") {
        setComments((list) => list.map((c) => (c.id === comment.id ? { ...c, score: data } : c)));
      }
    },
    [viewer, myVotes, supabase, loginHref],
  );

  const remove = useCallback(
    async (comment: CommentWithMeta) => {
      const snapshot = comments;
      const next = comments.filter((c) => c.id !== comment.id);
      setComments(next);
      const { error } = await supabase.from("comments").delete().eq("id", comment.id);
      if (error) {
        setComments(snapshot);
        toast.error("Couldn't delete comment", { description: error.message });
      } else {
        toast.success("Comment deleted");
      }
    },
    [comments, supabase],
  );

  const adminRemoved = useCallback((id: string) => {
    setComments((list) => list.filter((c) => c.id !== id));
  }, []);

  const added = useCallback((comment: CommentWithMeta) => {
    setComments((list) => [comment, ...list.filter((c) => c.id !== comment.id)]);
  }, []);

  return (
    <section aria-label="Comments" className={cn("flex flex-col gap-3", className)}>
      <header className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        <MessageSquare className="size-3.5" aria-hidden />
        {status === "ready" ? `${comments.length} ${comments.length === 1 ? "comment" : "comments"}` : "Comments"}
      </header>

      {status === "ready" &&
        (viewer ? (
          <CommentForm weldId={weldId} userId={viewer.id} onAdded={added} />
        ) : (
          <p className="rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted-foreground">
            <Link href={loginHref} className="font-medium text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>{" "}
            to join the discussion.
          </p>
        ))}

      {status === "loading" && <CommentListSkeleton />}

      {status === "error" && (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Couldn&apos;t load comments.
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              setStatus("loading");
              setReloadKey((k) => k + 1);
            }}
          >
            Retry
          </Button>
        </div>
      )}

      {status === "ready" && comments.length === 0 && (
        <p className="py-2 text-center text-sm text-muted-foreground">No comments yet. Be the first to weigh in.</p>
      )}

      {status === "ready" && comments.length > 0 && (
        <ul className="flex flex-col divide-y divide-border/60">
          <AnimatePresence initial={false}>
            {sortComments(comments).map((comment) => (
              <motion.li
                key={comment.id}
                layout="position"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.18 }}
                className="py-2.5 first:pt-0 last:pb-0"
              >
                <CommentItem
                  comment={comment}
                  myVote={myVotes[comment.id] ?? 0}
                  isOwner={viewer?.id === comment.user_id}
                  isAdmin={isAdmin}
                  onVote={vote}
                  onDelete={remove}
                  onAdminRemoved={adminRemoved}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

function CommentItem({
  comment,
  myVote,
  isOwner,
  isAdmin,
  onVote,
  onDelete,
  onAdminRemoved,
}: {
  comment: CommentWithMeta;
  myVote: CommentVoteValue;
  isOwner: boolean;
  isAdmin: boolean;
  onVote: (c: CommentWithMeta, v: 1 | -1) => void;
  onDelete: (c: CommentWithMeta) => void;
  onAdminRemoved: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <article className="flex gap-3">
      <UserAvatar username={comment.username} avatarPath={comment.author_avatar_path} size={24} className="mt-px" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
          <UsernameLink username={comment.username} score={comment.author_score} />
          <time dateTime={comment.created_at} className="text-muted-foreground" title={new Date(comment.created_at).toLocaleString()}>
            {relativeTime(comment.created_at)}
          </time>
        </div>
        <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap">{comment.body}</p>
        <div className="mt-1 -ml-1.5 flex flex-wrap items-center gap-1">
          <div className="flex items-center gap-0.5" role="group" aria-label="Comment score">
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Thumbs up"
              aria-pressed={myVote === 1}
              onClick={() => onVote(comment, 1)}
              className={cn(myVote === 1 && "bg-primary/15 text-primary hover:bg-primary/25 hover:text-primary")}
            >
              <ThumbsUp className={cn(myVote === 1 && "fill-current")} aria-hidden />
            </Button>
            <span
              aria-live="polite"
              className={cn(
                "min-w-6 text-center font-mono text-xs tabular-nums",
                comment.score > 0 && "text-primary",
                comment.score < 0 && "text-destructive",
                comment.score === 0 && "text-muted-foreground",
              )}
            >
              {formatScore(comment.score)}
            </span>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Thumbs down"
              aria-pressed={myVote === -1}
              onClick={() => onVote(comment, -1)}
              className={cn(
                myVote === -1 && "bg-destructive/15 text-destructive hover:bg-destructive/25 hover:text-destructive",
              )}
            >
              <ThumbsDown className={cn(myVote === -1 && "fill-current")} aria-hidden />
            </Button>
          </div>
          {isOwner &&
            (confirming ? (
              <>
                <span className="text-xs text-muted-foreground">Delete?</span>
                <Button size="xs" variant="destructive" onClick={() => onDelete(comment)}>
                  Delete
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                size="xs"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                onClick={() => setConfirming(true)}
              >
                <Trash2 aria-hidden />
                Delete
              </Button>
            ))}
          {isAdmin && !isOwner && (
            <AdminDeleteButton type="comment" id={comment.id} onDeleted={() => onAdminRemoved(comment.id)} />
          )}
        </div>
      </div>
    </article>
  );
}

function CommentForm({
  weldId,
  userId,
  onAdded,
}: {
  weldId: string;
  userId: string;
  onAdded: (c: CommentWithMeta) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const trimmed = body.trim();
  const tooLong = trimmed.length > MAX_BODY;
  const canSubmit = trimmed.length > 0 && !tooLong && !submitting;

  async function submit() {
    if (!canSubmit) return;
    setSubmitting(true);
    const { data: inserted, error } = await supabase
      .from("comments")
      .insert({ weld_id: weldId, user_id: userId, body: trimmed })
      .select("id")
      .single();
    if (error || !inserted) {
      setSubmitting(false);
      toast.error("Couldn't post comment", { description: isBannedError(error) ? BANNED_MESSAGE : error?.message });
      return;
    }
    const { data: row } = await supabase.from("comment_feed").select("*").eq("id", inserted.id).maybeSingle();
    setSubmitting(false);
    setBody("");
    if (row) onAdded(row as CommentWithMeta);
  }

  return (
    <form onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }} className="flex flex-col gap-2">
      <label htmlFor={`comment-${weldId}`} className="sr-only">
        Add a comment
      </label>
      <Textarea
        id={`comment-${weldId}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
        }}
        placeholder="Critique the bead, penetration, consistency…"
        maxLength={MAX_BODY + 50}
        rows={2}
        aria-invalid={tooLong || undefined}
        className="max-h-48 min-h-14 resize-none bg-background/60"
      />
      <div className="flex items-center justify-between gap-2">
        <span
          className={cn("font-mono text-[11px] tabular-nums text-muted-foreground", tooLong && "text-destructive")}
          aria-live="polite"
        >
          {trimmed.length}/{MAX_BODY}
        </span>
        <Button type="submit" size="sm" disabled={!canSubmit}>
          {submitting && <Loader2 className="animate-spin" aria-hidden />}
          Comment
        </Button>
      </div>
    </form>
  );
}

function CommentListSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading comments">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex gap-3">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
          <Skeleton className="h-14 w-6" />
        </div>
      ))}
    </div>
  );
}


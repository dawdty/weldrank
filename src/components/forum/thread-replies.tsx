"use client";

import { useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, MessageSquare, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AdminDeleteButton } from "@/components/admin/admin-delete-button";
import { createClient } from "@/lib/supabase/client";
import type { ForumPost } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CharCounter } from "./char-counter";
import { DeleteButton } from "./delete-button";
import { POST_BODY_MAX, forumErrorMessage, plural } from "./format";
import { PostCard } from "./post-card";
import { postBodySchema } from "./schemas";

export function ThreadReplies({
  threadId,
  threadAuthorId,
  initialReplies,
  viewerId,
  viewerIsAdmin = false,
  loginHref,
}: {
  threadId: string;
  threadAuthorId: string;
  initialReplies: ForumPost[];
  viewerId: string | null;
  /** Server-checked is_admin(); shows "Remove" on others' replies (the DB authorises it). */
  viewerIsAdmin?: boolean;
  loginHref: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [replies, setReplies] = useState(initialReplies);

  async function remove(post: ForumPost) {
    const { error, count } = await supabase.from("forum_posts").delete({ count: "exact" }).eq("id", post.id);
    if (error || count === 0) {
      toast.error("Couldn't delete reply", { description: error?.message ?? "It may already be gone." });
      return false;
    }
    setReplies((list) => list.filter((r) => r.id !== post.id));
    toast.success("Reply deleted");
    return true;
  }

  function added(post: ForumPost) {
    setReplies((list) => [...list.filter((r) => r.id !== post.id), post]);
    requestAnimationFrame(() =>
      document.getElementById(`post-${post.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
    );
  }

  return (
    <section aria-labelledby="replies-heading" className="flex flex-col gap-4">
      <h2
        id="replies-heading"
        className="flex items-center gap-2 text-xs font-medium tracking-wide text-muted-foreground uppercase"
      >
        <MessageSquare className="size-3.5" aria-hidden />
        {plural(replies.length, "reply", "replies")}
      </h2>

      {replies.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          No replies yet. Share what you know.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          <AnimatePresence initial={false}>
            {replies.map((reply) => (
              <motion.li
                key={reply.id}
                layout="position"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
              >
                <PostCard
                  id={`post-${reply.id}`}
                  post={reply}
                  isOp={reply.user_id === threadAuthorId}
                  actions={
                    viewerId === reply.user_id ? (
                      <DeleteButton label="Delete reply" onConfirm={() => remove(reply)} />
                    ) : viewerIsAdmin ? (
                      <AdminDeleteButton
                        type="forum_post"
                        id={reply.id}
                        onDeleted={() => setReplies((list) => list.filter((r) => r.id !== reply.id))}
                      />
                    ) : undefined
                  }
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
      )}

      {viewerId ? (
        <ReplyForm threadId={threadId} onAdded={added} />
      ) : (
        <p className="rounded-xl bg-card px-4 py-4 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">
          <Link href={loginHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>{" "}
          to reply to this thread.
        </p>
      )}
    </section>
  );
}

function ReplyForm({ threadId, onAdded }: { threadId: string; onAdded: (p: ForumPost) => void }) {
  const supabase = useMemo(() => createClient(), []);
  const id = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "posting" | "posted">("idle");
  const count = body.trim().length;
  const posting = status === "posting";

  async function submit() {
    if (posting) return;
    const parsed = postBodySchema.safeParse(body);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid reply.");
      textareaRef.current?.focus();
      return;
    }
    setError(null);
    setStatus("posting");
    const { data: inserted, error: insertError } = await supabase
      .from("forum_posts")
      .insert({ thread_id: threadId, body: parsed.data })
      .select("id")
      .single();
    if (insertError || !inserted) {
      setStatus("idle");
      toast.error(forumErrorMessage(insertError, "reply"));
      return;
    }
    const { data: row } = await supabase
      .from("forum_post_feed")
      .select("*")
      .eq("id", (inserted as { id: string }).id)
      .maybeSingle();
    setBody("");
    setStatus("posted");
    if (row) onAdded(row as ForumPost);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
      aria-busy={posting}
    >
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={`${id}-body`}>Your reply</Label>
        <CharCounter id={`${id}-count`} count={count} max={POST_BODY_MAX} />
      </div>
      <Textarea
        ref={textareaRef}
        id={`${id}-body`}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          if (error) setError(null);
          if (status === "posted") setStatus("idle");
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void submit();
          }
        }}
        placeholder="Add to the discussion… Links are fine, formatting isn't."
        rows={4}
        maxLength={POST_BODY_MAX + 500}
        disabled={posting}
        aria-invalid={Boolean(error) || count > POST_BODY_MAX || undefined}
        aria-describedby={cn(`${id}-count`, error && `${id}-error`)}
        className="max-h-[50vh] min-h-24 bg-background/60"
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {posting ? "Posting your reply…" : status === "posted" ? "Reply posted." : (
            <span className="hidden sm:inline">Plain text · ⌘/Ctrl + Enter to post</span>
          )}
        </p>
        <Button type="submit" disabled={posting || count === 0 || count > POST_BODY_MAX}>
          {posting ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />}
          Reply
        </Button>
      </div>
    </form>
  );
}

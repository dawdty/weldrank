import Link from "next/link";
import { Flame, MessageSquare } from "lucide-react";
import { UserAvatar } from "@/components/profile/user-avatar";
import { UsernameLink } from "@/components/weld/username-link";
import { Skeleton } from "@/components/ui/skeleton";
import type { ForumThread } from "@/lib/types";
import { cn } from "@/lib/utils";
import { plural } from "./format";
import { TimeAgo } from "./post-meta";

export function CategoryChip({ slug, name, className }: { slug: string; name: string; className?: string }) {
  return (
    <Link
      href={`/discuss/${slug}`}
      className={cn(
        "relative z-10 inline-flex h-5 items-center rounded-full bg-secondary px-2 text-[11px] font-medium text-secondary-foreground ring-1 ring-foreground/10 transition-colors hover:bg-primary/15 hover:text-primary",
        className,
      )}
    >
      {name}
    </Link>
  );
}

/**
 * One thread in a list. The title link is stretched over the whole row; inner
 * links (category chip, usernames) sit above it.
 */
export function ThreadRow({
  thread,
  showCategory = false,
  headingLevel = 3,
}: {
  thread: ForumThread;
  showCategory?: boolean;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const lastBy = thread.last_poster_username ?? thread.username;
  const lastByScore = thread.last_poster_username ? thread.last_poster_score : thread.author_score;
  const recentlyHot = thread.recent_post_count >= 5;
  return (
    <article className="group relative flex gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 focus-within:bg-muted/40 sm:gap-4">
      <UserAvatar username={thread.username} avatarPath={thread.author_avatar_path} size={40} className="mt-0.5" />

      <div className="min-w-0 flex-1">
        <Heading className="font-heading text-base leading-snug font-semibold text-pretty">
          <Link
            href={`/discuss/t/${thread.id}`}
            className="rounded-sm outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/60"
          >
            {thread.title}
          </Link>
          {recentlyHot && (
            <Flame className="ml-1.5 inline size-3.5 -translate-y-px text-primary" aria-label="Active right now" />
          )}
        </Heading>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {showCategory && <CategoryChip slug={thread.category_slug} name={thread.category_name} />}
          <span>
            by <UsernameLink username={thread.username} score={thread.author_score} className="relative z-10 text-xs" />
          </span>
          <span aria-hidden>·</span>
          <TimeAgo iso={thread.created_at} />
          {/* Compact stats on small screens */}
          <span className="flex items-center gap-1 sm:hidden">
            <span aria-hidden>·</span>
            <MessageSquare className="size-3" aria-hidden />
            {thread.reply_count.toLocaleString("en-US")}
          </span>
        </div>

        <p className="mt-1 text-xs text-muted-foreground sm:hidden">
          Last activity <TimeAgo iso={thread.last_post_at} /> by{" "}
          <UsernameLink username={lastBy} score={lastByScore} className="relative z-10 text-xs" />
        </p>
      </div>

      <div className="hidden w-20 shrink-0 flex-col items-center justify-center text-center sm:flex">
        <span className="font-mono text-lg leading-none font-semibold tabular-nums">
          {thread.reply_count.toLocaleString("en-US")}
        </span>
        <span className="mt-1 text-[11px] text-muted-foreground">{thread.reply_count === 1 ? "reply" : "replies"}</span>
        <span className="sr-only">{plural(thread.reply_count, "reply", "replies")}</span>
      </div>

      <div className="hidden w-40 shrink-0 flex-col justify-center text-right text-xs text-muted-foreground sm:flex">
        <TimeAgo iso={thread.last_post_at} className="text-foreground" />
        <span className="flex min-w-0 items-center justify-end gap-1">
          by <UsernameLink username={lastBy} score={lastByScore} className="relative z-10 min-w-0 truncate text-xs" />
        </span>
      </div>
    </article>
  );
}

export function ThreadList({
  threads,
  showCategory = false,
  label,
  className,
}: {
  threads: ForumThread[];
  showCategory?: boolean;
  label: string;
  className?: string;
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        "divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10",
        className,
      )}
    >
      {threads.map((t) => (
        <li key={t.id}>
          <ThreadRow thread={t} showCategory={showCategory} />
        </li>
      ))}
    </ul>
  );
}

export function ThreadListSkeletonRows({ count = 6 }: { count?: number }) {
  return (
    <ul
      aria-hidden
      className="divide-y divide-border/60 overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="flex gap-4 px-4 py-3.5">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="hidden h-8 w-20 sm:block" />
          <Skeleton className="hidden h-8 w-40 sm:block" />
        </li>
      ))}
    </ul>
  );
}

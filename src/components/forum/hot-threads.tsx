import Link from "next/link";
import { Flame, MessageSquare } from "lucide-react";
import { UserAvatar } from "@/components/profile/user-avatar";
import { UsernameLink } from "@/components/weld/username-link";
import type { ForumThread } from "@/lib/types";
import { plural } from "./format";
import { TimeAgo } from "./post-meta";
import { CategoryChip } from "./thread-row";

/** "Hot right now" strip on /discuss. Renders nothing when there are no hot threads. */
export function HotThreads({ threads }: { threads: ForumThread[] }) {
  if (threads.length === 0) return null;
  return (
    <section
      aria-labelledby="hot-heading"
      className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary/15 via-card to-card p-4 ring-1 ring-primary/25 sm:p-5"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -top-20 -right-16 size-56 rounded-full bg-primary/20 blur-3xl"
      />
      <div className="relative flex items-center gap-2">
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Flame className="size-4" aria-hidden />
        </span>
        <div>
          <h2 id="hot-heading" className="font-heading text-lg leading-tight font-bold tracking-tight">
            Hot right now
          </h2>
          <p className="text-xs text-muted-foreground">The busiest threads of the last 48 hours</p>
        </div>
      </div>

      <ol className="relative mt-4 grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
        {threads.map((t, i) => (
          <li key={t.id}>
            <article className="group relative flex h-full flex-col gap-2 rounded-xl bg-background/60 p-3.5 ring-1 ring-foreground/10 backdrop-blur transition-colors hover:bg-background/90 hover:ring-2 hover:ring-primary/60 focus-within:ring-primary/60">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-primary tabular-nums" aria-hidden>
                  #{i + 1}
                </span>
                <CategoryChip slug={t.category_slug} name={t.category_name} />
              </div>
              <h3 className="line-clamp-2 font-heading text-sm leading-snug font-semibold text-pretty">
                <Link
                  href={`/discuss/t/${t.id}`}
                  className="rounded-sm outline-none after:absolute after:inset-0 after:content-[''] group-hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/60"
                >
                  {t.title}
                </Link>
              </h3>
              <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <Flame className="size-3.5" aria-hidden />
                {plural(t.recent_post_count, "post")} in the last 48h
              </p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                <span className="flex min-w-0 items-center gap-1.5">
                  <UserAvatar username={t.username} avatarPath={t.author_avatar_path} size={20} />
                  <UsernameLink username={t.username} score={t.author_score} className="relative z-10 truncate text-xs" />
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="flex items-center gap-1" title={plural(t.reply_count, "reply", "replies")}>
                    <MessageSquare className="size-3" aria-hidden />
                    <span className="sr-only">Replies:</span>
                    {t.reply_count.toLocaleString("en-US")}
                  </span>
                  <TimeAgo iso={t.last_post_at} />
                </span>
              </div>
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}

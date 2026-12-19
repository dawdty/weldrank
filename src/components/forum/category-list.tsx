import Link from "next/link";
import { ChevronRight, CornerDownRight, MessageSquare } from "lucide-react";
import type { ForumCategory, ForumThread } from "@/lib/types";
import { plural } from "./format";
import { CategoryIcon } from "./category-icon";
import { TimeAgo } from "./post-meta";

export function CategoryList({
  categories,
  previews = {},
}: {
  categories: ForumCategory[];
  /** Most recently active thread per category slug; cards without one get no preview strip. */
  previews?: Record<string, ForumThread>;
}) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {categories.map((c) => {
        const latest = previews[c.slug];
        return (
          <li
            key={c.slug}
            className="flex flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 transition-all has-[a:hover]:ring-2 has-[a:hover]:ring-primary/60 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring/60"
          >
            <Link
              href={`/discuss/${c.slug}`}
              className="group flex flex-1 items-center gap-3.5 p-4 transition-colors outline-none hover:bg-muted/40"
            >
              <CategoryIcon slug={c.slug} />
              <div className="min-w-0 flex-1">
                <h3 className="font-heading font-semibold group-hover:text-primary">{c.name}</h3>
                <p className="line-clamp-1 text-sm text-muted-foreground">{c.description}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/80">{plural(c.thread_count, "thread")}</span>
                  <span aria-hidden>·</span>
                  {c.last_post_at ? (
                    <span>
                      active <TimeAgo iso={c.last_post_at} />
                    </span>
                  ) : (
                    <span>no posts yet</span>
                  )}
                </p>
              </div>
              <ChevronRight
                className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                aria-hidden
              />
            </Link>

            {latest && (
              <Link
                href={`/discuss/t/${latest.id}`}
                aria-label={`Latest in ${c.name}: ${latest.title}`}
                className="group/preview flex items-center gap-2 border-t border-foreground/10 bg-muted/30 px-4 py-2 text-xs transition-colors outline-none hover:bg-muted/60"
              >
                <CornerDownRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium text-foreground/90 group-hover/preview:text-primary">
                  {latest.title}
                </span>
                <span className="hidden shrink-0 truncate text-muted-foreground sm:inline max-w-28">
                  @{latest.last_poster_username ?? latest.username}
                </span>
                {latest.reply_count > 0 && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 text-muted-foreground tabular-nums">
                    <MessageSquare className="size-3" aria-hidden />
                    {latest.reply_count}
                  </span>
                )}
                <TimeAgo iso={latest.last_post_at} className="shrink-0 text-muted-foreground" />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}

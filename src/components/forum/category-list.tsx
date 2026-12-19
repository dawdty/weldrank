import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ForumCategory } from "@/lib/types";
import { plural } from "./format";
import { CategoryIcon } from "./category-icon";
import { TimeAgo } from "./post-meta";

export function CategoryList({ categories }: { categories: ForumCategory[] }) {
  return (
    <ul className="grid gap-2.5 sm:grid-cols-2">
      {categories.map((c) => (
        <li key={c.slug}>
          <Link
            href={`/discuss/${c.slug}`}
            className="group flex h-full items-center gap-3.5 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-all outline-none hover:bg-muted/40 hover:ring-2 hover:ring-primary/60 focus-visible:ring-2 focus-visible:ring-ring/60"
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
        </li>
      ))}
    </ul>
  );
}

import Link from "next/link";
import { ArrowBigUp, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CommentWithMeta } from "@/lib/types";

const dateFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export function ProfileCommentList({ comments }: { comments: CommentWithMeta[] }) {
  return (
    <ul className="grid gap-3">
      {comments.map((c) => (
        <li key={c.id} className="flex gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div
            className={cn(
              "flex w-10 shrink-0 flex-col items-center rounded-lg py-1 font-mono text-sm font-semibold tabular-nums",
              c.score > 0 ? "text-primary" : c.score < 0 ? "text-destructive" : "text-muted-foreground",
            )}
            aria-label={`Score ${c.score}`}
          >
            <ArrowBigUp aria-hidden className="size-5" />
            {c.score}
          </div>
          <div className="grid min-w-0 flex-1 gap-1.5">
            <p className="text-sm break-words whitespace-pre-line">{c.body}</p>
            <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
              <MessageSquare aria-hidden className="size-3.5" />
              on{" "}
              <Link
                href={`/weld/${c.weld_id}`}
                className="max-w-64 truncate font-medium text-foreground underline-offset-4 hover:text-primary hover:underline"
              >
                {c.weld_title}
              </Link>
              <span aria-hidden>·</span>
              <time dateTime={c.created_at}>{dateFormat.format(new Date(c.created_at))}</time>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

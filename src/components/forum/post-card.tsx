import type { ForumPost, ForumThread } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LinkifiedText } from "./linkified-text";
import { PostAuthor } from "./post-meta";

/** Small "OP" marker next to the thread author's name. */
export function OpBadge() {
  return (
    <span
      title="Original poster"
      className="rounded-full bg-primary/15 px-1.5 py-px text-[10px] font-semibold tracking-wide text-primary uppercase ring-1 ring-primary/25"
    >
      OP
    </span>
  );
}

/** A post body with author header. Works on server and client. */
export function PostCard({
  post,
  isOp = false,
  opening = false,
  actions,
  id,
  className,
}: {
  post: Pick<ForumPost | ForumThread, "username" | "author_avatar_path" | "author_score" | "created_at" | "body">;
  isOp?: boolean;
  opening?: boolean;
  actions?: React.ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <article
      id={id}
      className={cn(
        "scroll-mt-20 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5",
        opening && "ring-primary/25",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <PostAuthor
          username={post.username}
          avatarPath={post.author_avatar_path}
          score={post.author_score}
          createdAt={post.created_at}
          badge={isOp ? <OpBadge /> : undefined}
        />
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
      <LinkifiedText text={post.body} className={cn("mt-3", opening && "text-[0.95rem]")} />
    </article>
  );
}

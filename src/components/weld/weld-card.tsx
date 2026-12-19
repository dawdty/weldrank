"use client";

import { useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, MessageSquare, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CommentSection } from "@/components/comments/comment-section";
import { formatScore } from "@/components/comments/format";
import { UsernameLink } from "@/components/weld/username-link";
import { UserAvatar } from "@/components/profile/user-avatar";
import { AdminDeleteButton } from "@/components/admin/admin-delete-button";
import { useIsAdmin } from "@/components/admin/use-is-admin";
import { UserScore } from "@/components/weld/user-score";
import { formatScore as formatWeldScore, weldImageUrl } from "@/lib/welds";
import type { WeldWithMeta } from "@/lib/types";
import { cn } from "@/lib/utils";

export type WeldCardProps = {
  weld: WeldWithMeta;
  /** arena: clickable to vote; ranking: compact list tile; detail: full card */
  variant: "arena" | "ranking" | "detail";
  /** collapsible: comment button bottom-right expands section downward; expanded: shown immediately */
  commentsMode?: "collapsible" | "expanded" | "none";
  rank?: number;
  /** arena: called when the user picks this weld. ranking: called when the tile is clicked. */
  onSelect?: () => void;
  disabled?: boolean;
  /** arena result highlight after a vote */
  state?: "idle" | "won" | "lost";
  className?: string;
  /** Optional: load the image eagerly with high priority (above-the-fold cards). */
  priority?: boolean;
  /** Optional: accessible label for the select target (defaults depend on variant). */
  selectLabel?: string;
  /** detail: called after an admin removes this weld (default: go to /rankings). */
  onAdminDeleted?: () => void;
  /** Optional rank tint (see rankTint in src/components/rankings/rank-tint.ts): tile fill + outline colour. */
  tint?: { fill: string; ring: string };
};

function RankBadge({ rank, className }: { rank: number; className?: string }) {
  const podium = rank <= 3;
  return (
    <span
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-2 font-mono text-xs font-bold tabular-nums shadow-md ring-1 backdrop-blur-sm",
        rank === 1 && "bg-primary text-primary-foreground ring-primary/60 shadow-primary/40",
        rank === 2 && "bg-secondary text-secondary-foreground ring-secondary/60",
        rank === 3 && "bg-accent text-accent-foreground ring-accent/60",
        !podium && "bg-background/80 text-foreground ring-foreground/15",
        className,
      )}
      aria-label={`Rank ${rank}`}
    >
      {rank === 1 && <Trophy className="size-3.5" aria-hidden />}#{rank}
    </span>
  );
}

export function WeldCard({
  weld,
  variant,
  commentsMode,
  rank,
  onSelect,
  disabled,
  state = "idle",
  className,
  priority,
  selectLabel,
  onAdminDeleted,
  tint,
}: WeldCardProps) {
  const isAdmin = useIsAdmin();
  const mode = commentsMode ?? (variant === "detail" ? "expanded" : "collapsible");
  const [open, setOpen] = useState(false);
  const [commentCount, setCommentCount] = useState(weld.comment_count);
  const showComments = mode === "expanded" || (mode === "collapsible" && open);

  const selectable = (variant === "arena" || variant === "ranking") && !!onSelect;
  const isDetail = variant === "detail";
  const score = Math.round(weld.score);
  const ratio = weld.width && weld.height ? `${weld.width} / ${weld.height}` : "4 / 3";
  const isArena = variant === "arena";

  const image = (
    <div
      className={cn(
        "relative w-full overflow-hidden bg-muted",
        variant === "ranking" ? "aspect-4/3" : "aspect-(--weld-ratio)",
        // Phones stack the two arena cards: each image gets half the leftover height so both
        // cards + header + vote bar fit in one screen (see arena.tsx for the height budget).
        isArena && "max-h-[55vh] max-sm:aspect-auto max-sm:h-[max(5.5rem,calc((100dvh-24rem)/2))] max-sm:max-h-none",
        isDetail && "max-h-[75vh]",
      )}
      style={variant === "ranking" ? undefined : ({ "--weld-ratio": ratio } as CSSProperties)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Supabase storage host isn't in next.config images */}
      <img
        src={weldImageUrl(weld.image_path)}
        alt={weld.title}
        width={weld.width ?? undefined}
        height={weld.height ?? undefined}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        draggable={false}
        className={cn(
          "size-full transition-transform duration-500 ease-out",
          variant === "ranking" ? "object-cover" : "object-contain",
          selectable &&
            !disabled &&
            "group-hover/select:scale-[1.03] group-active/select:scale-[0.97] group-active/select:brightness-90",
        )}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2.5">
        {rank != null ? <RankBadge rank={rank} /> : <span />}
        <span
          className={cn(
            "inline-flex items-baseline rounded-md bg-background/85 px-2 py-0.5 font-heading leading-tight font-bold text-primary tabular-nums shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm",
            variant === "ranking" && "text-base",
            isArena && "text-base sm:text-lg",
            isDetail && "px-2.5 py-1 text-lg sm:text-xl",
          )}
        >
          {formatWeldScore(score)}
          <span className={cn("ml-1 text-xs font-medium text-muted-foreground", isDetail && "sm:text-sm")}>pts</span>
        </span>
      </div>
      {selectable && !disabled && state === "idle" && (
        <div className="pointer-events-none absolute inset-0 flex items-end justify-center bg-linear-to-t from-background/70 via-transparent to-transparent p-3 opacity-0 transition-opacity duration-200 group-hover/select:opacity-100 group-focus-visible/select:opacity-100">
          <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground shadow-lg">
            {variant === "arena" ? "Pick this weld" : "View weld"}
          </span>
        </div>
      )}
      <AnimatePresence>
        {state === "won" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-primary/15"
          >
            <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl shadow-primary/40">
              <Check className="size-8" strokeWidth={3} aria-hidden />
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  const heading = (
    <div className={cn("flex flex-col gap-2 px-3.5 pt-3", isArena && "max-sm:px-2.5 max-sm:pt-2", isDetail && "px-5 pt-4")}>
      <h3
        className={cn(
          "font-heading leading-snug font-semibold text-card-foreground",
          isDetail ? "text-xl sm:text-2xl" : "line-clamp-2 text-base",
          isArena && "max-sm:line-clamp-1 max-sm:text-sm",
        )}
      >
        {weld.title}
      </h3>
      {weld.tags.length > 0 && (
        <ul className={cn("flex flex-wrap gap-1.5", isArena && "max-sm:hidden")} aria-label="Tags">
          {weld.tags.map((tag) => (
            <li key={tag}>
              <Badge variant="outline" className="font-mono text-[11px] lowercase text-muted-foreground">
                {tag}
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const commentButtonLabel = `${commentCount} ${commentCount === 1 ? "comment" : "comments"}`;
  const commentButton =
    mode === "expanded" ? null : (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (mode === "collapsible") setOpen((o) => !o);
          else onSelect?.();
        }}
        onKeyDown={(e) => e.stopPropagation()}
        aria-expanded={mode === "collapsible" ? open : undefined}
        aria-controls={mode === "collapsible" ? `weld-comments-${weld.id}` : undefined}
        aria-label={mode === "collapsible" ? `${open ? "Hide" : "Show"} ${commentButtonLabel}` : commentButtonLabel}
        className={cn(
          // after: extends the hit area to 44px without growing the visual button.
          "relative inline-flex h-8 shrink-0 items-center gap-1.5 self-end rounded-lg after:absolute after:-inset-1.5 after:content-[''] border border-border bg-background/60 px-2.5 text-xs font-medium text-muted-foreground transition-colors outline-none hover:border-primary/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
          open && "border-primary/60 bg-primary/10 text-primary",
        )}
      >
        <MessageSquare className="size-4" aria-hidden />
        <span className="font-mono tabular-nums">{commentCount}</span>
        {mode === "collapsible" && (
          <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} aria-hidden />
        )}
      </button>
    );

  const footer = (
    <div
      className={cn(
        "flex items-end gap-3 px-3.5 pt-2 pb-3.5",
        isArena && "max-sm:items-center max-sm:gap-2 max-sm:px-2.5 max-sm:pt-1.5 max-sm:pb-2.5",
        isDetail && "px-5 pb-4",
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
            <span className={cn(isArena && "max-sm:sr-only")}>by</span>
            <UserAvatar username={weld.username} avatarPath={weld.author_avatar_path} size={20} />
            <UsernameLink username={weld.username} score={weld.author_score} className="min-w-0 truncate" />
          </span>
          {isDetail && (
            <>
              <span aria-hidden>·</span>
              <span className="font-mono tabular-nums">
                {weld.wins}W – {weld.losses}L
              </span>
              {isAdmin && (
                <AdminDeleteButton
                  type="weld"
                  id={weld.id}
                  onDeleted={onAdminDeleted}
                  redirectTo={onAdminDeleted ? undefined : "/rankings"}
                  className="-my-1"
                />
              )}
            </>
          )}
        </p>
        {isDetail && weld.source_credit && (
          <p className="text-[11px] text-muted-foreground">
            Photo:{" "}
            {weld.source_url ? (
              <a
                href={weld.source_url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                onClick={(e) => e.stopPropagation()}
                className="underline underline-offset-2 hover:text-foreground"
              >
                {weld.source_credit}
              </a>
            ) : (
              weld.source_credit
            )}
            {weld.source_license && <span>, {weld.source_license}</span>}
          </p>
        )}
        {weld.top_comment_body && mode !== "expanded" && !open && (
          <p
            className={cn(
              "line-clamp-2 text-xs leading-relaxed text-card-foreground opacity-80",
              isArena && "max-sm:hidden",
            )}
          >
            {weld.top_comment_username && (
              <span className="font-medium text-primary">
                @{weld.top_comment_username}
                {weld.top_comment_author_score != null && (
                  <UserScore score={weld.top_comment_author_score} className="ml-1 font-normal not-italic" />
                )}{" "}
              </span>
            )}
            <span className="italic">“{weld.top_comment_body}”</span>
            {weld.top_comment_score != null && (
              <span className="ml-1.5 font-mono text-[11px] text-muted-foreground not-italic">
                {formatScore(weld.top_comment_score)}
              </span>
            )}
          </p>
        )}
      </div>
      {commentButton}
    </div>
  );

  const comments =
    mode === "none" ? null : (
      <AnimatePresence initial={false}>
        {showComments && (
          <motion.div
            key="comments"
            id={`weld-comments-${weld.id}`}
            initial={mode === "expanded" ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className={cn("border-t border-dashed border-border bg-muted/30 px-3.5 py-3.5", isDetail && "px-5 py-4")}>
              <CommentSection weldId={weld.id} onCountChange={setCommentCount} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    );

  return (
    <motion.article
      animate={{
        scale: state === "won" ? 1.02 : state === "lost" ? 0.98 : 1,
        opacity: state === "lost" ? 0.55 : 1,
      }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      data-variant={variant}
      data-state={state}
      data-comments-open={(mode === "collapsible" && open) || undefined}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-sm ring-1 ring-foreground/10 transition-[box-shadow,filter]",
        selectable && !disabled && "hover:shadow-lg hover:ring-2 hover:ring-primary/60",
        "has-[[data-weld-select]:focus-visible]:ring-2 has-[[data-weld-select]:focus-visible]:ring-ring",
        selectable && !disabled && "has-[[data-weld-select]:active]:ring-2 has-[[data-weld-select]:active]:ring-primary",
        state === "won" && "shadow-xl shadow-primary/25 ring-2 ring-primary",
        state === "lost" && "grayscale-[0.6]",
        className,
      )}
      style={
        tint ? { backgroundImage: tint.fill, outline: `1px solid ${tint.ring}`, outlineOffset: -1 } : undefined
      }
    >
      {selectable ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          data-weld-select=""
          aria-disabled={disabled || undefined}
          aria-label={selectLabel ?? (variant === "arena" ? `Pick “${weld.title}”` : `Open “${weld.title}”`)}
          onClick={() => {
            if (!disabled) onSelect?.();
          }}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect?.();
            }
          }}
          className={cn(
            "group/select flex flex-1 flex-col outline-none [-webkit-tap-highlight-color:transparent]",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
        >
          {image}
          {heading}
        </div>
      ) : (
        <div className="flex flex-col">
          {image}
          {heading}
        </div>
      )}
      {footer}
      {comments}
    </motion.article>
  );
}

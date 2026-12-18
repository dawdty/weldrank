import { UserAvatar } from "@/components/profile/user-avatar";
import { UsernameLink } from "@/components/weld/username-link";
import { cn } from "@/lib/utils";
import { fullDate, timeAgo } from "./format";

/** Relative time with the absolute date on hover. */
export function TimeAgo({ iso, className }: { iso: string; className?: string }) {
  return (
    <time dateTime={iso} title={fullDate(iso)} className={className} suppressHydrationWarning>
      {timeAgo(iso)}
    </time>
  );
}

/** Avatar + @username + time, used at the top of every post. */
export function PostAuthor({
  username,
  avatarPath,
  score,
  createdAt,
  badge,
  className,
}: {
  username: string;
  avatarPath: string | null;
  /** Author's Weldrank score, shown after the handle. */
  score?: number | null;
  createdAt: string;
  badge?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <UserAvatar username={username} avatarPath={avatarPath} size={36} />
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm">
        <UsernameLink username={username} score={score} />
        {badge}
        <TimeAgo iso={createdAt} className="text-xs text-muted-foreground" />
      </div>
    </div>
  );
}

import { Users } from "lucide-react";
import { rankTint } from "@/components/rankings/rank-tint";
import { UserAvatar } from "@/components/profile/user-avatar";
import { CumulativeScore, UserScore } from "@/components/weld/user-score";
import { UsernameLink } from "@/components/weld/username-link";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { SortOrder } from "./sort-toggle";

const LIMIT = 50;

export type LeaderboardUser = {
  id: string;
  username: string;
  avatar_path: string | null;
  user_score: number; // this week's score
  cumulative_score: number;
  weld_count: number;
  best_score: number;
  rank: number;
};

/** Left column of /rankings: users ranked by this week's score (sum of their current weld scores). */
export async function UserLeaderboard({ sort }: { sort: SortOrder }) {
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("user_leaderboard")
    .select("*", { count: "exact" })
    .order("user_score", { ascending: sort === "asc" })
    .order("username", { ascending: true })
    .limit(LIMIT);
  const users = (data ?? []) as LeaderboardUser[];
  const total = count ?? users.length;

  return (
    <section aria-labelledby="user-rankings-heading" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="user-rankings-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
          <Users className="size-4 text-primary" aria-hidden />
          Welders
        </h2>
        <span className="text-xs text-muted-foreground">this week</span>
      </div>
      {error ? (
        <p className="p-4 text-sm text-destructive">Couldn&apos;t load user rankings.</p>
      ) : users.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">No welders on the board this week yet.</p>
      ) : (
        <ol className="max-h-[70vh] divide-y overflow-y-auto lg:max-h-[calc(100dvh-14rem)]">
          {users.map((u) => {
            const tint = rankTint(u.rank, total);
            return (
              <li
                key={u.id}
                className="flex items-center gap-3 px-3 py-2.5"
                style={{ backgroundImage: tint.fill }}
              >
                <span
                  className={cn(
                    "w-7 shrink-0 text-center font-mono text-xs font-semibold tabular-nums",
                    u.rank > 3 && "text-muted-foreground",
                  )}
                  style={u.rank <= 3 ? { color: tint.accent } : undefined}
                >
                  #{u.rank}
                </span>
                <UserAvatar username={u.username} avatarPath={u.avatar_path} size={28} />
                <div className="min-w-0 flex-1">
                  <UsernameLink username={u.username} className="block truncate text-sm font-medium" />
                  <p className="flex items-center gap-1 text-xs text-muted-foreground">
                    {u.weld_count} {u.weld_count === 1 ? "weld" : "welds"}
                    <span aria-hidden className="text-muted-foreground/60">·</span>
                    <CumulativeScore score={u.cumulative_score} className="text-muted-foreground" />
                  </p>
                </div>
                <UserScore score={u.user_score} separator={false} className="text-sm" />
              </li>
            );
          })}
        </ol>
      )}
      {total > users.length && (
        <p className="border-t px-4 py-2 text-xs text-muted-foreground">
          Showing {sort === "asc" ? "lowest" : "top"} {users.length} of {total.toLocaleString()}
        </p>
      )}
    </section>
  );
}

export function UserLeaderboardSkeleton() {
  return <div className="h-96 animate-pulse rounded-xl border bg-card" aria-busy="true" aria-label="Loading user rankings" />;
}

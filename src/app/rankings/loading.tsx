import { Skeleton } from "@/components/ui/skeleton";
import { RankingsGridSkeleton, RankingsHeader } from "./rankings-skeleton";
import { UserLeaderboardSkeleton } from "./user-leaderboard";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Skeleton className="h-22 w-full rounded-xl" />
      <RankingsHeader>
        <Skeleton className="h-10 w-64 rounded-lg" />
      </RankingsHeader>
      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] lg:items-start">
        <UserLeaderboardSkeleton />
        <RankingsGridSkeleton />
      </div>
    </div>
  );
}

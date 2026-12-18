import { Skeleton } from "@/components/ui/skeleton";
import { RankingsGridSkeleton, RankingsHeader } from "./rankings-skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      <RankingsHeader>
        <Skeleton className="h-10 w-64 rounded-lg" />
      </RankingsHeader>
      <RankingsGridSkeleton />
    </div>
  );
}

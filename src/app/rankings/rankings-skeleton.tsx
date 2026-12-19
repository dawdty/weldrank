import { Skeleton } from "@/components/ui/skeleton";

export function RankingsGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
      aria-label="Loading rankings"
    >
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          <Skeleton className="aspect-4/3 w-full rounded-none" />
          <div className="space-y-2.5 p-3.5">
            <Skeleton className="h-4 w-3/4" />
            <div className="flex gap-1.5">
              <Skeleton className="h-5 w-12 rounded-full" />
              <Skeleton className="h-5 w-10 rounded-full" />
            </div>
            <div className="flex items-end justify-between gap-3 pt-1">
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-full" />
              </div>
              <Skeleton className="h-8 w-14" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function RankingsHeader({ children }: { children?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Weekly Rankings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This week’s welders and welds, ranked by head-to-head votes. When the clock hits zero, each welder’s weekly score is added to their cumulative score and the board is cleared.
        </p>
      </div>
      {children}
    </div>
  );
}

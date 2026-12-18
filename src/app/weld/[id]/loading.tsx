import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8"
      aria-busy="true"
      aria-label="Loading weld"
    >
      <Skeleton className="h-7 w-28" />
      <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <Skeleton className="aspect-4/3 w-full rounded-none" />
        <div className="space-y-3 px-5 py-4">
          <Skeleton className="h-7 w-2/3" />
          <div className="flex gap-1.5">
            <Skeleton className="h-5 w-14 rounded-full" />
            <Skeleton className="h-5 w-10 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-40" />
        </div>
        <div className="space-y-4 border-t border-dashed border-border bg-muted/30 px-5 py-4">
          <Skeleton className="h-16 w-full" />
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-3.5 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

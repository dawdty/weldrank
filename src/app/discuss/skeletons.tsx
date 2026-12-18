import { Skeleton } from "@/components/ui/skeleton";
import { ThreadListSkeletonRows } from "@/components/forum/thread-row";

export function DiscussIndexSkeleton() {
  return (
    <div className="flex flex-col gap-8" aria-busy="true" aria-label="Loading forum">
      <Skeleton className="h-52 w-full rounded-2xl" />
      <div className="grid gap-3">
        <Skeleton className="h-6 w-32" />
        <div className="grid gap-2.5 sm:grid-cols-2">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-[5.5rem] rounded-xl" />
          ))}
        </div>
      </div>
      <div className="grid gap-3">
        <Skeleton className="h-6 w-24" />
        <ThreadListSkeletonRows count={6} />
      </div>
    </div>
  );
}

export function CategoryHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-4 w-40" />
      <div className="flex items-start gap-4">
        <Skeleton className="size-12 rounded-xl" />
        <div className="grid flex-1 gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
      </div>
    </div>
  );
}

export function CategorySkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading threads">
      <CategoryHeaderSkeleton />
      <ThreadListSkeletonRows count={10} />
    </div>
  );
}

export function ThreadSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading thread">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-9 w-3/4" />
      <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <div className="flex items-center gap-3">
          <Skeleton className="size-9 rounded-full" />
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="mt-4 grid gap-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="flex items-center gap-3">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="h-4 w-32" />
          </div>
          <div className="mt-3 grid gap-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NewThreadSkeleton() {
  return (
    <div className="grid gap-5 rounded-2xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6" aria-busy="true" aria-label="Loading form">
      {[0, 1].map((i) => (
        <div key={i} className="grid gap-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-8 w-full" />
        </div>
      ))}
      <div className="grid gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-48 w-full" />
      </div>
      <Skeleton className="ml-auto h-9 w-32" />
    </div>
  );
}

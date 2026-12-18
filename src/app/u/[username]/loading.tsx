import { Skeleton } from "@/components/ui/skeleton";

export default function ProfileLoading() {
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8" aria-busy="true" aria-label="Loading profile">
      <div className="rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
        <div className="flex items-start gap-4">
          <Skeleton className="size-16 rounded-2xl" />
          <div className="grid gap-2">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-4 w-56" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[4.5rem] rounded-xl" />
          ))}
        </div>
      </div>
      <div className="grid gap-4">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3] rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

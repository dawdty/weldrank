import { Skeleton } from "@/components/ui/skeleton";
import { NewThreadSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <NewThreadSkeleton />
    </div>
  );
}

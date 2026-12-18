import { DiscussHeader } from "@/components/forum/discuss-header";
import { DiscussIndexSkeleton } from "./skeletons";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <DiscussHeader />
      <DiscussIndexSkeleton />
    </div>
  );
}

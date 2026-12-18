import { CategorySkeleton } from "../skeletons";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <CategorySkeleton />
    </div>
  );
}

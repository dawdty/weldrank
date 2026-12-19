import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Clock, MessagesSquare } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { DiscussHeader } from "@/components/forum/discuss-header";
import { CategoryList } from "@/components/forum/category-list";
import { ForumEmptyState } from "@/components/forum/empty-state";
import { HotThreads } from "@/components/forum/hot-threads";
import { ActiveUsersMap } from "@/components/presence/active-users-map";
import { ThreadList } from "@/components/forum/thread-row";
import { getCategories, getHotThreads, getLatestThreadByCategory, getLatestThreads } from "./data";
import { DiscussIndexSkeleton } from "./skeletons";

export const metadata: Metadata = {
  title: "Discuss · WeldRank",
  description: "Talk welding technique, gear, jobs, projects and certification with other welders.",
};

export default function DiscussPage() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      <DiscussHeader />
      <Suspense fallback={<DiscussIndexSkeleton />}>
        <DiscussIndex />
      </Suspense>
    </div>
  );
}

async function DiscussIndex() {
  const [hot, categories, latest] = await Promise.all([getHotThreads(), getCategories(), getLatestThreads()]);
  const previews = await getLatestThreadByCategory(categories.filter((c) => c.thread_count > 0).map((c) => c.slug));

  return (
    <>
      <HotThreads threads={hot} />

      <ActiveUsersMap />

      <section aria-labelledby="categories-heading" className="grid gap-3">
        <h2 id="categories-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
          <MessagesSquare className="size-4 text-primary" aria-hidden />
          Categories
        </h2>
        <CategoryList categories={categories} previews={previews} />
      </section>

      <section aria-labelledby="latest-heading" className="grid gap-3">
        <h2 id="latest-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
          <Clock className="size-4 text-primary" aria-hidden />
          Latest
        </h2>
        {latest.length > 0 ? (
          <ThreadList threads={latest} showCategory label="Latest threads" />
        ) : (
          <ForumEmptyState icon={MessagesSquare} title="No threads yet">
            <p>Be the first to start a conversation.</p>
            <Link href="/discuss/new" className={buttonVariants({ size: "sm", className: "mt-3" })}>
              Start a thread
            </Link>
          </ForumEmptyState>
        )}
      </section>
    </>
  );
}

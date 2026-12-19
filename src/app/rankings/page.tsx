import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Swords } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/server";
import type { WeldWithMeta } from "@/lib/types";
import { cn } from "@/lib/utils";
import { RankingsGrid, type RankedWeld } from "./rankings-grid";
import { RankingsGridSkeleton, RankingsHeader } from "./rankings-skeleton";
import { SortToggle, type SortOrder } from "./sort-toggle";
import { UserLeaderboard, UserLeaderboardSkeleton } from "./user-leaderboard";
import { WeekCountdown } from "./week-countdown";

export const metadata: Metadata = {
  title: "Weekly Rankings · Weldrank",
  description: "This week's welds and welders, ranked by head-to-head votes. Resets every Saturday night.",
};

const PAGE_SIZE = 24;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

export default function RankingsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <>
            <RankingsHeader>
              <Skeleton className="h-10 w-64 rounded-lg" />
            </RankingsHeader>
            <Skeleton className="h-22 w-full rounded-xl" />
            <div className="grid gap-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] lg:items-start">
              <UserLeaderboardSkeleton />
              <RankingsGridSkeleton />
            </div>
          </>
        }
      >
        <Rankings searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Rankings({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const sort: SortOrder = first(params.sort) === "asc" ? "asc" : "desc";
  const requestedPage = Math.max(1, Math.floor(Number(first(params.page)) || 1));

  const supabase = await createClient();
  const from = (requestedPage - 1) * PAGE_SIZE;
  const [{ data, count, error }, { data: week }] = await Promise.all([
    supabase
      .from("weld_feed")
      .select("*", { count: "exact" })
      .order("score", { ascending: sort === "asc" })
      .order("created_at", { ascending: sort === "asc" })
      .order("id", { ascending: sort === "desc" })
      .range(from, from + PAGE_SIZE - 1),
    supabase.from("weekly_reset_state").select("ends_at").maybeSingle<{ ends_at: string }>(),
  ]);

  const total = count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const welds = (data ?? []) as WeldWithMeta[];

  // Rank is always the weld's true leaderboard position (1 = best), whichever way we sort.
  const items: RankedWeld[] = welds.map((weld, i) => ({
    weld,
    rank: sort === "desc" ? from + i + 1 : total - from - i,
  }));

  const href = (page: number) => {
    const qs = new URLSearchParams();
    if (sort === "asc") qs.set("sort", "asc");
    if (page > 1) qs.set("page", String(page));
    const s = qs.toString();
    return s ? `/rankings?${s}` : "/rankings";
  };

  return (
    <>
      <RankingsHeader>
        <SortToggle sort={sort} />
      </RankingsHeader>

      {week?.ends_at && <WeekCountdown key={week.ends_at} endsAt={week.ends_at} />}

      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,20rem)_minmax(0,1fr)] lg:items-start">
        <aside className="lg:sticky lg:top-20">
          <Suspense fallback={<UserLeaderboardSkeleton />}>
            <UserLeaderboard sort={sort} />
          </Suspense>
        </aside>
        <div className="flex min-w-0 flex-col gap-6">
          {error ? (
            <div className="rounded-xl bg-destructive/10 p-6 text-sm text-destructive ring-1 ring-destructive/20">
              Couldn&apos;t load rankings right now. Please try again in a moment.
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
              <Swords className="size-8 text-muted-foreground" aria-hidden />
              <p className="font-heading text-lg font-semibold">
                {total > 0 ? "Nothing on this page" : "No welds this week yet"}
              </p>
              <p className="max-w-sm text-sm text-muted-foreground">
                {total > 0
                  ? "You've gone past the last page."
                  : "The board was just cleared. Upload a weld to get on this week's rankings."}
              </p>
              <Link href={total > 0 ? href(1) : "/upload"} className={buttonVariants({ variant: "default" })}>
                {total > 0 ? "Back to page 1" : "Upload a weld"}
              </Link>
            </div>
          ) : (
            <RankingsGrid items={items} total={total} />
          )}

          {pageCount > 1 && items.length > 0 && (
            <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-2">
              <PageLink href={href(requestedPage - 1)} disabled={requestedPage <= 1} rel="prev">
                <ChevronLeft aria-hidden />
                Previous
              </PageLink>
              <p className="text-sm text-muted-foreground">
                Page <span className="font-mono text-foreground">{requestedPage}</span> of{" "}
                <span className="font-mono text-foreground">{pageCount}</span>
                <span className="hidden sm:inline"> · {total.toLocaleString()} welds</span>
              </p>
              <PageLink href={href(requestedPage + 1)} disabled={requestedPage >= pageCount} rel="next">
                Next
                <ChevronRight aria-hidden />
              </PageLink>
            </nav>
          )}
        </div>
      </div>
    </>
  );
}

function PageLink({
  href,
  disabled,
  rel,
  children,
}: {
  href: string;
  disabled: boolean;
  rel: "prev" | "next";
  children: React.ReactNode;
}) {
  const className = cn(buttonVariants({ variant: "outline" }), disabled && "pointer-events-none opacity-50");
  if (disabled) {
    return (
      <span aria-disabled="true" className={className}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} rel={rel} className={className}>
      {children}
    </Link>
  );
}

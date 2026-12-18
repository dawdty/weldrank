import { Suspense } from "react";
import { Arena, type Pair } from "@/components/arena/arena";
import { ArenaSkeleton } from "@/components/arena/arena-states";
import { createClient } from "@/lib/supabase/server";
import { getVoteProgress } from "@/lib/vote-progress";
import type { WeldWithMeta } from "@/lib/types";

export default function Home() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 pt-3 pb-32 sm:gap-6 sm:pt-10">
      {/* Kept short on phones so both arena cards fit on one screen (budget in arena.tsx). */}
      <header className="flex flex-col items-center gap-2 text-center">
        <h1 className="font-heading text-xl font-bold tracking-tight sm:text-4xl">
          Which weld is <span className="text-primary">better</span>?
        </h1>
        <p className="hidden max-w-prose text-sm text-muted-foreground sm:block sm:text-base">
          Pick the cleaner bead. Every vote moves the rankings.
        </p>
      </header>
      {/* Request-time data (cookies / headers) must stay inside a Suspense boundary under cacheComponents. */}
      <Suspense fallback={<ArenaSkeleton />}>
        <ArenaLoader />
      </Suspense>
    </div>
  );
}

async function ArenaLoader() {
  const supabase = await createClient();

  const [{ data: auth }, matchup] = await Promise.all([
    supabase.auth.getUser(),
    supabase.rpc("get_matchup", { p_exclude: [] }),
  ]);
  const user = auth.user ?? null;
  const voteCount = await getVoteProgress(user?.id ?? null);

  const rows = (matchup.data ?? null) as WeldWithMeta[] | null;
  const initialPair: Pair | null =
    !matchup.error && rows && rows.length >= 2 && rows[0].id !== rows[1].id ? [rows[0], rows[1]] : null;
  // Only claim "empty" when the query succeeded; on error the client retries.
  const initialEmpty = !matchup.error && !initialPair;

  return <Arena initialPair={initialPair} initialEmpty={initialEmpty} signedIn={!!user} initialVoteCount={voteCount} />;
}

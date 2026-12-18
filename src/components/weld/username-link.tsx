"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, MapPin, Swords, UserRound } from "lucide-react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/client";
import { accountAgeDays } from "@/lib/welds";
import type { Profile } from "@/lib/types";
import { cn } from "@/lib/utils";

type ProfileState = { status: "loading" } | { status: "ready"; profile: Profile | null } | { status: "error" };

// Module-level cache so hovering the same username twice doesn't refetch.
const profileCache = new Map<string, Promise<Profile | null>>();

function loadProfile(username: string) {
  const key = username.toLowerCase();
  let pending = profileCache.get(key);
  if (!pending) {
    pending = (async () => {
      const { data, error } = await createClient()
        .from("public_profiles")
        .select("*")
        .eq("username", username)
        .maybeSingle();
      if (error) throw error;
      return (data as Profile | null) ?? null;
    })();
    pending.catch(() => profileCache.delete(key));
    profileCache.set(key, pending);
  }
  return pending;
}

function formatLocation(p: Profile) {
  return [p.location_city, p.location_region, p.location_country].filter(Boolean).join(", ");
}

function formatAge(days: number) {
  if (days === 0) return "Joined today";
  if (days === 1) return "Joined 1 day ago";
  return `Joined ${days.toLocaleString()} days ago`;
}

export function UsernameLink({
  username,
  className,
  showAt = true,
}: {
  username: string;
  className?: string;
  /** Prefix with "@" (default true). */
  showAt?: boolean;
}) {
  const [state, setState] = useState<ProfileState | null>(null);
  const href = `/u/${encodeURIComponent(username)}`;

  function handleOpenChange(open: boolean) {
    if (!open || state?.status === "ready") return;
    setState({ status: "loading" });
    loadProfile(username).then(
      (profile) => setState({ status: "ready", profile }),
      () => setState({ status: "error" }),
    );
  }

  return (
    <HoverCard onOpenChange={handleOpenChange}>
      <HoverCardTrigger
        delay={250}
        render={<Link href={href} />}
        // Usernames live inside clickable cards (arena/rankings): never trigger the card.
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className={cn(
          "rounded-sm font-medium text-foreground underline-offset-4 outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/60",
          className,
        )}
      >
        {showAt && "@"}
        {username}
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-72 p-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 font-heading text-lg font-semibold text-primary uppercase ring-1 ring-primary/30"
          >
            {username.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-semibold">@{username}</p>
            <p className="text-xs text-muted-foreground">Welder</p>
          </div>
        </div>

        <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
          {(state === null || state.status === "loading") && (
            <>
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3.5 w-24" />
            </>
          )}
          {state?.status === "error" && <p>Couldn&apos;t load profile.</p>}
          {state?.status === "ready" && !state.profile && <p>Profile not found.</p>}
          {state?.status === "ready" && state.profile && (
            <>
              <p className="flex items-center gap-2">
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{formatLocation(state.profile) || "Location unknown"}</span>
              </p>
              <p className="flex items-center gap-2">
                <CalendarDays className="size-3.5 shrink-0" aria-hidden />
                {formatAge(accountAgeDays(state.profile.created_at))}
              </p>
              <p className="flex items-center gap-2">
                <Swords className="size-3.5 shrink-0" aria-hidden />
                {state.profile.vote_count.toLocaleString()} {state.profile.vote_count === 1 ? "vote" : "votes"} cast
              </p>
            </>
          )}
        </div>

        <Link
          href={href}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3 w-full")}
        >
          <UserRound aria-hidden />
          View profile
        </Link>
      </HoverCardContent>
    </HoverCard>
  );
}

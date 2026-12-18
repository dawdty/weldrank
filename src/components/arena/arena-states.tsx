import Link from "next/link";
import { RefreshCw, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function ArenaSkeleton() {
  return (
    <div className="flex flex-row gap-2 sm:gap-4 md:gap-6" aria-busy="true" aria-label="Loading matchup">
      {[0, 1].map((i) => (
        <div key={i} className="min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-card">
          <Skeleton className="aspect-4/3 w-full rounded-none max-sm:aspect-3/4 max-sm:max-h-[calc(100dvh-21rem)]" />
          <div className="space-y-2 p-2.5 sm:p-4">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ArenaEmpty({ signedIn }: { signedIn: boolean }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <div className="flex size-12 items-center justify-center rounded-lg bg-primary/15 text-primary">
        <Upload className="size-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <h2 className="font-heading text-lg font-semibold">Not enough welds to battle yet</h2>
        <p className="text-sm text-muted-foreground">
          The arena needs at least two welds. Be one of the first to put a bead on the board.
        </p>
      </div>
      <Link href={signedIn ? "/upload" : "/login?next=/upload"} className={buttonVariants({ size: "lg" })}>
        <Upload aria-hidden />
        Upload a weld
      </Link>
    </div>
  );
}

export function ArenaError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl border border-border bg-card/50 px-6 py-12 text-center"
    >
      <div className="space-y-1">
        <h2 className="font-heading text-lg font-semibold">Couldn&apos;t load a matchup</h2>
        <p className="text-sm text-muted-foreground">Check your connection and try again.</p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw aria-hidden />
        Try again
      </Button>
    </div>
  );
}

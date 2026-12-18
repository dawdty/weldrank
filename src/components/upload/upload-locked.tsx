import Link from "next/link";
import { Lock, Swords } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function UploadLocked({ voteCount, required }: { voteCount: number; required: number }) {
  const remaining = Math.max(0, required - voteCount);
  const done = Math.min(voteCount, required);
  return (
    <Card className="relative overflow-hidden">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-primary/10 blur-3xl"
      />
      <CardHeader>
        <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
          <Lock className="size-5" aria-hidden />
        </div>
        <CardTitle className="text-xl">Uploads unlock after {required} votes</CardTitle>
        <CardDescription>
          Judge a few matchups first so you know what the arena looks like. {remaining} more{" "}
          {remaining === 1 ? "vote" : "votes"} to go.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between text-sm">
            <span id="vote-progress-label" className="font-medium">
              Votes cast
            </span>
            <span className="font-mono text-muted-foreground tabular-nums">
              {done}/{required}
            </span>
          </div>
          <div
            role="progressbar"
            aria-labelledby="vote-progress-label"
            aria-valuemin={0}
            aria-valuemax={required}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${required} votes`}
            className="flex gap-1.5"
          >
            {Array.from({ length: required }, (_, i) => (
              <span
                key={i}
                className={cn("h-2 flex-1 rounded-full transition-colors", i < done ? "bg-primary" : "bg-muted")}
              />
            ))}
          </div>
        </div>
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          <Swords data-icon="inline-start" />
          Go vote
        </Link>
      </CardContent>
    </Card>
  );
}

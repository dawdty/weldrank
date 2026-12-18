"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";

export default function DiscussError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center" role="alert">
      <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <TriangleAlert aria-hidden className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">Couldn&apos;t load the forum</h1>
      <p className="text-sm text-muted-foreground">Something went wrong on our end. Please try again in a moment.</p>
      <div className="flex gap-2">
        <Button onClick={() => reset()}>Try again</Button>
        <Link href="/discuss" className={buttonVariants({ variant: "outline" })}>
          Discuss home
        </Link>
      </div>
    </div>
  );
}

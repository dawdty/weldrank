import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export function DiscussHeader() {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-heading text-3xl font-bold tracking-tight">Discuss</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Technique, gear, jobs and builds — talk shop with other welders.
        </p>
      </div>
      <Link href="/discuss/new" className={buttonVariants({ size: "lg", className: "self-start sm:self-auto" })}>
        <Plus aria-hidden />
        New thread
      </Link>
    </div>
  );
}

import Link from "next/link";
import { SearchX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function WeldNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-24 text-center">
      <SearchX className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="font-heading text-2xl font-bold">Weld not found</h1>
      <p className="text-sm text-muted-foreground">It may have been deleted by its owner, or the link is wrong.</p>
      <Link href="/rankings" className={buttonVariants({ variant: "default" })}>
        Browse rankings
      </Link>
    </div>
  );
}

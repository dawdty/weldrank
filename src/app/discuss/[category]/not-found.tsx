import Link from "next/link";
import { MessagesSquare } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function CategoryNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <MessagesSquare aria-hidden className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">Category not found</h1>
      <p className="text-sm text-muted-foreground">That forum category doesn&apos;t exist. Pick one from the list.</p>
      <Link href="/discuss" className={buttonVariants({ variant: "outline" })}>
        All categories
      </Link>
    </div>
  );
}

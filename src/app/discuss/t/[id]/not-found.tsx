import Link from "next/link";
import { MessageSquareOff } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function ThreadNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <MessageSquareOff aria-hidden className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">Thread not found</h1>
      <p className="text-sm text-muted-foreground">It may have been deleted by its author, or the link is wrong.</p>
      <Link href="/discuss" className={buttonVariants({ variant: "outline" })}>
        Back to Discuss
      </Link>
    </div>
  );
}

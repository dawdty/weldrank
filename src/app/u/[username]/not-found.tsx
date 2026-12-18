import Link from "next/link";
import { UserX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function ProfileNotFound() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <UserX aria-hidden className="size-6" />
      </div>
      <h1 className="text-xl font-semibold">Welder not found</h1>
      <p className="text-sm text-muted-foreground">No one goes by that username. Check the spelling, or browse the rankings.</p>
      <Link href="/rankings" className={buttonVariants({ variant: "outline" })}>
        View rankings
      </Link>
    </div>
  );
}

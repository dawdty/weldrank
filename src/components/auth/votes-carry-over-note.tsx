import { History } from "lucide-react";

/** Shown on /login and /signup when heading to /upload: anonymous votes are claimed on sign-in. */
export function VotesCarryOverNote() {
  return (
    <p className="mb-4 flex items-start gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs text-foreground ring-1 ring-primary/20">
      <History aria-hidden className="mt-px size-3.5 shrink-0 text-primary" />
      Your votes from this device carry over to your account.
    </p>
  );
}

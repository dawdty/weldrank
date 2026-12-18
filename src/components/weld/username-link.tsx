// STUB — owned by the card/comments agent. Username with a hover/tooltip
// preview (location, account age) linking to /u/[username].
"use client";
import Link from "next/link";

export function UsernameLink({ username, className }: { username: string; className?: string }) {
  return (
    <Link href={`/u/${encodeURIComponent(username)}`} className={className}>
      @{username}
    </Link>
  );
}

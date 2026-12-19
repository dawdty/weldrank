import Link from "next/link";
import { Flame } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { UserMenu } from "@/components/auth/user-menu";
import { ActiveUsersBadge } from "@/components/presence/active-users-badge";

const NAV = [
  { href: "/", label: "Vote" },
  { href: "/rankings", label: "Rankings" },
  { href: "/discuss", label: "Discuss" },
  { href: "/upload", label: "Upload" },
  { href: "/about", label: "About" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight" aria-label="WeldRank home">
          <Flame className="size-5 text-primary" />
          <span className="hidden sm:inline">WeldRank</span>
        </Link>
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:flex-none sm:gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={buttonVariants({ variant: "ghost", size: "sm", className: "shrink-0 px-2 sm:px-3" })}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <ActiveUsersBadge />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

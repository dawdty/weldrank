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
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Flame className="size-5 text-primary" />
          Weldrank
        </Link>
        <nav className="flex items-center gap-1">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <ActiveUsersBadge />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

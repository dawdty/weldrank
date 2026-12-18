import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Pagination({
  page,
  pageCount,
  href,
  summary,
}: {
  page: number;
  pageCount: number;
  href: (page: number) => string;
  summary?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-2">
      <PageLink href={href(page - 1)} disabled={page <= 1} rel="prev">
        <ChevronLeft aria-hidden />
        Previous
      </PageLink>
      <p className="text-sm text-muted-foreground">
        Page <span className="font-mono text-foreground">{page}</span> of{" "}
        <span className="font-mono text-foreground">{pageCount}</span>
        {summary && <span className="hidden sm:inline"> · {summary}</span>}
      </p>
      <PageLink href={href(page + 1)} disabled={page >= pageCount} rel="next">
        Next
        <ChevronRight aria-hidden />
      </PageLink>
    </nav>
  );
}

function PageLink({
  href,
  disabled,
  rel,
  children,
}: {
  href: string;
  disabled: boolean;
  rel: "prev" | "next";
  children: React.ReactNode;
}) {
  const className = cn(buttonVariants({ variant: "outline" }), disabled && "pointer-events-none opacity-50");
  if (disabled) {
    return (
      <span aria-disabled="true" className={className}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} rel={rel} className={className}>
      {children}
    </Link>
  );
}

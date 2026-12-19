import Link from "next/link";
import { ArrowDownWideNarrow, ArrowUpNarrowWide } from "lucide-react";
import { cn } from "@/lib/utils";

export type SortOrder = "desc" | "asc";

const OPTIONS: { value: SortOrder; label: string; Icon: typeof ArrowDownWideNarrow }[] = [
  { value: "desc", label: "Highest first", Icon: ArrowDownWideNarrow },
  { value: "asc", label: "Lowest first", Icon: ArrowUpNarrowWide },
];

export function SortToggle({ sort }: { sort: SortOrder }) {
  return (
    <nav aria-label="Sort order" className="inline-flex shrink-0 self-start rounded-lg bg-muted p-1 ring-1 ring-foreground/10 sm:self-auto">
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = value === sort;
        return (
          <Link
            key={value}
            href={value === "desc" ? "/rankings" : "/rankings?sort=asc"}
            aria-current={active ? "page" : undefined}
            scroll={false}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              active
                ? "bg-background text-foreground shadow-sm ring-1 ring-foreground/10"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

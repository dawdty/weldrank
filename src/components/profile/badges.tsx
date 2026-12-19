import { AdminDeleteButton } from "@/components/admin/admin-delete-button";
import { cn } from "@/lib/utils";

/** Row of the public `badges` table (supabase/migrations/20261227000000_badges.sql). */
export type WeeklyBadge = {
  id: number;
  uid: string; // handle for the admin Remove action
  kind: "top_welder" | "best_weld";
  place: 1 | 2 | 3;
  week_number: number;
  week_ending: string;
  score: number;
  weld_title: string | null;
};

const PLACE_NAME = { 1: "1st", 2: "2nd", 3: "3rd" } as const;

/** Shining pill colours for the weekly top welders. */
const SHINE = {
  1: {
    bg: "linear-gradient(135deg,#fff3b0 0%,#f5c542 30%,#c8921a 62%,#f9d976 100%)",
    shadow: "0 0 0 1px rgba(255,236,170,.7) inset, 0 0 18px -4px rgba(245,197,66,.75)",
    ink: "#3a2604",
    emblem: "#3a2604",
    emblemInk: "#f9d976",
  },
  2: {
    bg: "linear-gradient(135deg,#ffffff 0%,#dfe3e8 30%,#9aa2ad 62%,#eef1f4 100%)",
    shadow: "0 0 0 1px rgba(255,255,255,.75) inset, 0 0 16px -4px rgba(210,218,228,.6)",
    ink: "#1f2329",
    emblem: "#2a2f36",
    emblemInk: "#e6eaef",
  },
  3: {
    bg: "linear-gradient(135deg,#ffd9b5 0%,#e09a5e 30%,#9c5a2a 62%,#f0b888 100%)",
    shadow: "0 0 0 1px rgba(255,214,180,.65) inset, 0 0 16px -4px rgba(224,154,94,.65)",
    ink: "#2e1605",
    emblem: "#3b1e0a",
    emblemInk: "#f0b888",
  },
} as const;

/** Matte medal colours for the week's best welds. */
const MATTE = {
  1: { bg: "#3d3217", border: "#8a6d22", ink: "#f2cf6a", chip: "#c9a23a", chipInk: "#2c2104" },
  2: { bg: "#2f3338", border: "#7b838d", ink: "#dde2e8", chip: "#aab2bc", chipInk: "#1d2126" },
  3: { bg: "#3a2719", border: "#8c5a33", ink: "#eab68a", chip: "#b87a48", chipInk: "#2a1607" },
} as const;

function TopWelderBadge({ badge }: { badge: WeeklyBadge }) {
  const c = SHINE[badge.place];
  return (
    <span
      className="badge-shine inline-flex items-center gap-2 rounded-full py-1 pr-3 pl-1"
      style={{ background: c.bg, boxShadow: c.shadow, color: c.ink }}
      title={`#${badge.place} welder of week ${badge.week_number} (weekly score ${badge.score})`}
    >
      <svg width="26" height="26" viewBox="0 0 38 38" aria-hidden className="shrink-0">
        <path d="M19 2 34 10.5v17L19 36 4 27.5v-17Z" fill={c.emblem} />
        <text
          x="19"
          y="25"
          textAnchor="middle"
          fontFamily="var(--font-oxanium), sans-serif"
          fontWeight="700"
          fontSize="17"
          fill={c.emblemInk}
        >
          {badge.place}
        </text>
      </svg>
      <span className="font-heading text-[13px] font-bold whitespace-nowrap">
        #{badge.place} Welder · Week {badge.week_number}
      </span>
    </span>
  );
}

function BestWeldBadge({ badge }: { badge: WeeklyBadge }) {
  const c = MATTE[badge.place];
  return (
    <span
      className="inline-flex items-center gap-2 rounded-lg border py-1 pr-3 pl-1"
      style={{ background: c.bg, borderColor: c.border, color: c.ink }}
      title={`${PLACE_NAME[badge.place]} best weld of week ${badge.week_number}${badge.weld_title ? `: “${badge.weld_title}”` : ""} (${badge.score} pts)`}
    >
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-md"
        style={{ background: c.chip, color: c.chipInk }}
        aria-hidden
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" />
          <circle cx="12" cy="8" r="6" />
        </svg>
      </span>
      <span className="font-heading text-[13px] font-bold whitespace-nowrap">
        Best Weld (Week {badge.week_number})
        <span className="sr-only">, {PLACE_NAME[badge.place]} place</span>
      </span>
    </span>
  );
}

/**
 * Profile badge row, newest week first; top-welder badges before best-weld ones within a week.
 * `canRemove` (viewer is an admin) adds a small × after each badge.
 */
export function ProfileBadges({
  badges,
  canRemove = false,
  className,
}: {
  badges: WeeklyBadge[];
  canRemove?: boolean;
  className?: string;
}) {
  if (badges.length === 0) return null;
  return (
    <ul aria-label="Badges" className={cn("flex flex-wrap items-center gap-2", className)}>
      {badges.map((b) => (
        <li key={b.id} className="inline-flex items-center gap-0.5">
          {b.kind === "top_welder" ? <TopWelderBadge badge={b} /> : <BestWeldBadge badge={b} />}
          {canRemove && <AdminDeleteButton type="badge" id={b.uid} compact />}
        </li>
      ))}
    </ul>
  );
}

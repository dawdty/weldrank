import Link from "next/link";
import { CalendarDays, MapPin, Trophy, Upload, Vote, Flame } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatLocation } from "@/lib/geo";
import { accountAgeDays, formatScore } from "@/lib/welds";
import type { Profile } from "@/lib/types";
import { AdminBadge, BannedBadge } from "@/components/admin/admin-badge";
import { BanControls } from "@/components/admin/ban-controls";
import { BANNED_MESSAGE } from "@/lib/banned";
import { CumulativeScore, UserScore } from "@/components/weld/user-score";
import { AvatarEditor } from "./avatar-editor";
import { ProfileBadges, type WeeklyBadge } from "./badges";
import { UserAvatar } from "./user-avatar";

const joinedFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const numberFormat = new Intl.NumberFormat("en-US");

export function ProfileHeader({
  profile,
  weldCount,
  bestScore,
  isSelf,
  isAdmin = false,
  canModerate = false,
  badges = [],
  canRemoveBadges = false,
}: {
  profile: Profile;
  weldCount: number;
  bestScore: number | null;
  isSelf: boolean;
  /** This profile belongs to a site admin ("Admin" badge). */
  isAdmin?: boolean;
  /** Viewer is an admin and may ban/unban this user. */
  canModerate?: boolean;
  /** Weekly awards, newest first. */
  badges?: WeeklyBadge[];
  /** Viewer is an admin: show a Remove × on each badge. */
  canRemoveBadges?: boolean;
}) {
  const location = formatLocation(profile);
  const days = accountAgeDays(profile.created_at);

  const stats = [
    { label: "Votes cast", value: numberFormat.format(profile.vote_count), icon: Vote },
    { label: "Welds", value: numberFormat.format(weldCount), icon: Flame },
    { label: "Best score", value: bestScore == null ? "—" : formatScore(bestScore), icon: Trophy },
    { label: days === 1 ? "Day on site" : "Days on site", value: numberFormat.format(days), icon: CalendarDays },
  ];

  return (
    <section aria-labelledby="profile-name" className="relative overflow-hidden rounded-2xl bg-card p-6 ring-1 ring-foreground/10">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-primary/15 blur-3xl"
      />
      <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          {isSelf ? (
            <AvatarEditor username={profile.username} avatarPath={profile.avatar_path} />
          ) : (
            <UserAvatar
              username={profile.username}
              avatarPath={profile.avatar_path}
              size={96}
              className="ring-2 ring-primary/30"
            />
          )}
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 id="profile-name" className="font-mono text-2xl font-semibold tracking-tight">
                @{profile.username}
              </h1>
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                this week: <UserScore score={profile.weekly_score} separator={false} className="text-base" />
              </span>
              <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                all time: <CumulativeScore score={profile.user_score} className="text-sm" />
              </span>
              {isSelf && <Badge variant="secondary">You</Badge>}
              {isAdmin && <AdminBadge />}
              {profile.is_banned && <BannedBadge />}
            </div>
            <ProfileBadges badges={badges} canRemove={canRemoveBadges} className="py-1" />
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin aria-hidden className="size-4 text-primary" />
              <span className="sr-only">Location: </span>
              {location ?? <span className="italic">Unknown location</span>}
            </p>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CalendarDays aria-hidden className="size-4" />
              <span>
                Joined{" "}
                <time dateTime={profile.created_at}>{joinedFormat.format(new Date(profile.created_at))}</time> ·{" "}
                {days === 0 ? "today" : `${numberFormat.format(days)} day${days === 1 ? "" : "s"} ago`}
              </span>
            </p>
          </div>
        </div>
        {isSelf && !profile.is_banned && (
          <Link href="/upload" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Upload />
            Upload a weld
          </Link>
        )}
        {canModerate && (
          <BanControls userId={profile.id} username={profile.username} isBanned={profile.is_banned} />
        )}
      </div>

      {isSelf && profile.is_banned && (
        <p role="status" className="relative mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {BANNED_MESSAGE}
        </p>
      )}

      <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl bg-muted/40 px-4 py-3 ring-1 ring-foreground/5">
            <dt className="flex items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              <Icon aria-hidden className="size-3.5" />
              {label}
            </dt>
            <dd className="mt-1 font-mono text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

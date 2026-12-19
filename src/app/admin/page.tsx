import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { KeyRound, ScrollText, ShieldCheck, UserX } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { UnbanButton } from "@/components/admin/ban-controls";
import { StepUpBanner } from "@/components/admin/step-up-banner";
import { UserScore } from "@/components/weld/user-score";
import { getAdminViewer } from "@/lib/admin";
import { cn } from "@/lib/utils";
import { AUDIT_LIMIT, getAdminDashboard, type AdminAction } from "./data";

export const metadata: Metadata = {
  title: "Admin · WeldRank",
  robots: { index: false, follow: false },
};

const dateTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

const ACTION_LABEL: Record<AdminAction["action"], string> = {
  delete_weld: "Removed weld",
  delete_comment: "Removed comment",
  delete_forum_thread: "Removed thread",
  delete_forum_post: "Removed reply",
  ban_user: "Banned",
  unban_user: "Unbanned",
};

export default function AdminPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-8 sm:px-6">
      <Suspense fallback={<AdminSkeleton />}>
        <AdminDashboard />
      </Suspense>
    </div>
  );
}

async function AdminDashboard() {
  const admin = await getAdminViewer();
  if (!admin) notFound();

  const dashboard = await getAdminDashboard(admin.supabase);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="flex items-center gap-2 font-heading text-2xl font-bold tracking-tight">
            <ShieldCheck className="size-6 text-primary" aria-hidden />
            Admin
          </h1>
          <p className="text-sm text-muted-foreground">Moderation log and active bans. Every action is recorded.</p>
        </div>
        <Link href="/admin/security" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <KeyRound aria-hidden />
          Two-factor security
        </Link>
      </header>

      {dashboard.mfaRequired ? (
        <StepUpBanner />
      ) : (
        <>
          <section aria-labelledby="bans-heading" className="grid gap-3">
            <h2 id="bans-heading" className="flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <UserX className="size-4" aria-hidden />
              Banned users ({dashboard.bans.length})
            </h2>
            {dashboard.bans.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                Nobody is banned.
              </p>
            ) : (
              <ul className="grid gap-2">
                {dashboard.bans.map((b) => (
                  <li
                    key={b.user_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10"
                  >
                    <div className="grid min-w-0 gap-0.5 text-sm">
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <Link href={`/u/${encodeURIComponent(b.username)}`} className="truncate font-mono font-medium hover:underline">
                          @{b.username}
                        </Link>
                        <ScoreFor id={b.user_id} scores={dashboard.scores} />
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Since {dateTime.format(new Date(b.banned_at))} ·{" "}
                        {b.banned_until ? `until ${dateTime.format(new Date(b.banned_until))}` : "permanent"}
                        {b.banned_by_username && (
                          <>
                            {" "}
                            · by @{b.banned_by_username}
                            {b.banned_by && <ScoreFor id={b.banned_by} scores={dashboard.scores} className="ml-1 align-middle" />}
                          </>
                        )}
                      </span>
                      {b.ban_reason && <span className="text-xs break-words">“{b.ban_reason}”</span>}
                    </div>
                    <UnbanButton userId={b.user_id} username={b.username} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="audit-heading" className="grid gap-3">
            <h2 id="audit-heading" className="flex items-center gap-2 text-sm font-semibold tracking-wide uppercase">
              <ScrollText className="size-4" aria-hidden />
              Audit log <span className="font-normal text-muted-foreground normal-case">(latest {AUDIT_LIMIT})</span>
            </h2>
            {dashboard.actions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                No admin actions yet.
              </p>
            ) : (
              <ol className="divide-y divide-border/60 rounded-xl bg-card ring-1 ring-foreground/10">
                {dashboard.actions.map((a) => (
                  <AuditRow key={a.id} action={a} usernames={dashboard.usernames} scores={dashboard.scores} />
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </>
  );
}

function detailSummary(a: AdminAction): string | null {
  const d = a.details ?? {};
  const str = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : null);
  switch (a.action) {
    case "delete_weld":
    case "delete_forum_thread":
      return str("title");
    case "delete_comment":
    case "delete_forum_post":
      return str("body");
    case "ban_user": {
      const until = str("banned_until");
      return until ? `until ${dateTime.format(new Date(until))}` : "permanent";
    }
    default:
      return null;
  }
}

/** WeldRank score badge for a user id, when known. */
function ScoreFor({ id, scores, className }: { id: string; scores: Map<string, number>; className?: string }) {
  const score = scores.get(id);
  return score == null ? null : <UserScore score={score} className={className} />;
}

function AuditRow({
  action: a,
  usernames,
  scores,
}: {
  action: AdminAction;
  usernames: Map<string, string>;
  scores: Map<string, number>;
}) {
  const adminName = usernames.get(a.admin_id);
  const targetName = a.target_user_id ? usernames.get(a.target_user_id) : undefined;
  const summary = detailSummary(a);
  return (
    <li className="grid gap-1 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className={cn("font-medium", a.action === "ban_user" && "text-destructive")}>{ACTION_LABEL[a.action]}</span>
        {targetName ? (
          <span className="inline-flex items-center gap-1">
            <Link href={`/u/${encodeURIComponent(targetName)}`} className="font-mono text-xs hover:underline">
              @{targetName}
            </Link>
            {a.target_user_id && <ScoreFor id={a.target_user_id} scores={scores} />}
          </span>
        ) : (
          a.target_user_id && <span className="font-mono text-xs text-muted-foreground">deleted user</span>
        )}
        <span className="text-xs text-muted-foreground">
          by {adminName ? `@${adminName}` : a.admin_id.slice(0, 8)}
          {adminName && <ScoreFor id={a.admin_id} scores={scores} className="ml-1 align-middle" />} ·{" "}
          <time dateTime={a.created_at}>{dateTime.format(new Date(a.created_at))}</time>
        </span>
      </div>
      {summary && <p className="line-clamp-2 text-xs break-words text-muted-foreground">{summary}</p>}
      {a.reason && <p className="text-xs break-words">Reason: {a.reason}</p>}
    </li>
  );
}

function AdminSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-label="Loading admin">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

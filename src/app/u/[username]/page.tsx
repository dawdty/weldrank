import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Flame, MessageSquare } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getUser } from "@/lib/supabase/server";
import { getAdminViewer, isAdminUser } from "@/lib/admin";
import { formatLocation } from "@/lib/geo";
import { ProfileHeader } from "@/components/profile/profile-header";
import { ProfileTabs } from "@/components/profile/profile-tabs";
import { ProfileWeldGrid } from "@/components/profile/profile-weld-grid";
import { ProfileCommentList } from "@/components/profile/profile-comment-list";
import { EmptyState } from "@/components/profile/empty-state";
import { COMMENTS_LIMIT, WELDS_LIMIT, getProfileByUsername, getUserBadges, getUserComments, getUserWelds } from "./data";

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const profile = await getProfileByUsername(username);
  if (!profile) return { title: "Welder not found · WeldRank" };
  const location = formatLocation(profile);
  return {
    title: `@${profile.username} · WeldRank`,
    description: `Welds and comments by @${profile.username}${location ? ` from ${location}` : ""} on WeldRank.`,
  };
}

export default async function ProfilePage({ params }: Props) {
  const { username } = await params;
  const profile = await getProfileByUsername(username);
  if (!profile) notFound();

  const [{ welds, total: weldTotal, bestScore }, { comments, total: commentTotal }, viewer, viewerAdmin, profileIsAdmin, badges] =
    await Promise.all([
      getUserWelds(profile.id),
      getUserComments(profile.id),
      getUser(),
      getAdminViewer(),
      isAdminUser(profile.id),
      getUserBadges(profile.id),
    ]);
  const isSelf = viewer?.id === profile.id;
  // Ban controls: admins viewing a non-admin (the DB refuses admin targets anyway).
  const canModerate = viewerAdmin !== null && !isSelf && !profileIsAdmin;

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8">
      <ProfileHeader
        profile={profile}
        weldCount={weldTotal}
        bestScore={bestScore}
        isSelf={isSelf}
        isAdmin={profileIsAdmin}
        canModerate={canModerate}
        badges={badges}
        canRemoveBadges={viewerAdmin !== null}
      />

      <ProfileTabs
        weldCount={weldTotal}
        commentCount={commentTotal}
        welds={
          welds.length ? (
            <div className="grid gap-3">
              <ProfileWeldGrid welds={welds} />
              {weldTotal > WELDS_LIMIT && (
                <p className="text-center text-xs text-muted-foreground">Showing top {WELDS_LIMIT} of {weldTotal} welds.</p>
              )}
            </div>
          ) : (
            <EmptyState icon={Flame} title={isSelf ? "You haven't uploaded a weld yet" : "No welds yet"}>
              {isSelf ? (
                <>
                  <p>Cast 10 votes in the arena, then share your best bead.</p>
                  <Link href="/upload" className={buttonVariants({ size: "sm", className: "mt-3" })}>
                    Upload a weld
                  </Link>
                </>
              ) : (
                <p>@{profile.username} hasn&apos;t uploaded any welds.</p>
              )}
            </EmptyState>
          )
        }
        comments={
          comments.length ? (
            <div className="grid gap-3">
              <ProfileCommentList comments={comments} />
              {commentTotal > COMMENTS_LIMIT && (
                <p className="text-center text-xs text-muted-foreground">
                  Showing latest {COMMENTS_LIMIT} of {commentTotal} comments.
                </p>
              )}
            </div>
          ) : (
            <EmptyState icon={MessageSquare} title="No comments yet">
              <p>{isSelf ? "Your comments on welds will show up here." : `@${profile.username} hasn't commented yet.`}</p>
            </EmptyState>
          )
        }
      />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs } from "@/components/forum/breadcrumbs";
import { DeleteThreadButton } from "@/components/forum/delete-thread-button";
import { PostCard } from "@/components/forum/post-card";
import { TimeAgo } from "@/components/forum/post-meta";
import { ThreadReplies } from "@/components/forum/thread-replies";
import { CategoryChip } from "@/components/forum/thread-row";
import { AdminDeleteButton } from "@/components/admin/admin-delete-button";
import { getAdminViewer } from "@/lib/admin";
import { getUser } from "@/lib/supabase/server";
import { getReplies, getThread } from "../../data";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const thread = await getThread(id);
  if (!thread) return { title: "Thread not found · WeldRank" };
  const description = thread.body.replace(/\s+/g, " ").trim().slice(0, 160);
  const title = `${thread.title} · ${thread.category_name} · WeldRank`;
  return {
    title,
    description,
    openGraph: { title: thread.title, description, type: "article" },
  };
}

// Awaiting params here is covered by the segment's loading.tsx Suspense boundary.
export default async function ThreadPage({ params }: Props) {
  const { id } = await params;
  const thread = await getThread(id);
  if (!thread) notFound();

  const [replies, viewer, admin] = await Promise.all([getReplies(thread.id), getUser(), getAdminViewer()]);
  const isOwner = viewer?.id === thread.user_id;
  const isAdmin = admin !== null;
  const loginHref = `/login?next=${encodeURIComponent(`/discuss/t/${thread.id}`)}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <Breadcrumbs
          items={[
            { href: "/discuss", label: "Discuss" },
            { href: `/discuss/${thread.category_slug}`, label: thread.category_name },
          ]}
        />
        <h1 className="font-heading text-2xl leading-tight font-bold tracking-tight text-balance break-words sm:text-3xl">
          {thread.title}
        </h1>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <CategoryChip slug={thread.category_slug} name={thread.category_name} />
          <span>
            Started <TimeAgo iso={thread.created_at} />
          </span>
          <span aria-hidden>·</span>
          <span>
            Last activity <TimeAgo iso={thread.last_post_at} />
          </span>
        </p>
      </div>

      <PostCard
        post={thread}
        opening
        isOp
        actions={
          isOwner ? (
            <DeleteThreadButton threadId={thread.id} categorySlug={thread.category_slug} />
          ) : isAdmin ? (
            <AdminDeleteButton type="forum_thread" id={thread.id} redirectTo={`/discuss/${thread.category_slug}`} />
          ) : undefined
        }
      />

      <ThreadReplies
        threadId={thread.id}
        threadAuthorId={thread.user_id}
        initialReplies={replies}
        viewerId={viewer?.id ?? null}
        viewerIsAdmin={isAdmin}
        loginHref={loginHref}
      />
    </div>
  );
}

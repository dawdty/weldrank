import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MessagesSquare, Plus } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/forum/breadcrumbs";
import { CategoryIcon } from "@/components/forum/category-icon";
import { ForumEmptyState } from "@/components/forum/empty-state";
import { Pagination } from "@/components/forum/pagination";
import { ThreadList, ThreadListSkeletonRows } from "@/components/forum/thread-row";
import { plural } from "@/components/forum/format";
import type { ForumCategory } from "@/lib/types";
import { getCategory, getCategoryThreads } from "../data";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
type Props = { params: Promise<{ category: string }>; searchParams: SearchParams };

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { category: slug } = await params;
  const category = await getCategory(slug);
  if (!category) return { title: "Category not found · Weldrank" };
  return {
    title: `${category.name} · Discuss · Weldrank`,
    description: category.description,
  };
}

// Awaiting params here is covered by the segment's loading.tsx Suspense boundary.
export default async function CategoryPage({ params, searchParams }: Props) {
  const { category: slug } = await params;
  const category = await getCategory(slug);
  if (!category) notFound();

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
      <CategoryHeader category={category} />
      <Suspense fallback={<ThreadListSkeletonRows count={10} />}>
        <CategoryThreads category={category} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function CategoryHeader({ category }: { category: ForumCategory }) {
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs items={[{ href: "/discuss", label: "Discuss" }, { label: category.name }]} />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-start gap-4">
          <CategoryIcon slug={category.slug} className="size-12" />
          <div className="min-w-0">
            <h1 className="font-heading text-3xl font-bold tracking-tight">{category.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{category.description}</p>
          </div>
        </div>
        <Link
          href={`/discuss/new?category=${encodeURIComponent(category.slug)}`}
          className={buttonVariants({ size: "lg", className: "self-start sm:self-auto" })}
        >
          <Plus aria-hidden />
          New thread
        </Link>
      </div>
    </div>
  );
}

function first(v: string | string[] | undefined) {
  return Array.isArray(v) ? v[0] : v;
}

async function CategoryThreads({ category, searchParams }: { category: ForumCategory; searchParams: SearchParams }) {
  const sp = await searchParams;
  const page = Math.max(1, Math.floor(Number(first(sp.page)) || 1));
  const { threads, total, pageCount } = await getCategoryThreads(category.slug, page);

  const href = (p: number) => (p > 1 ? `/discuss/${category.slug}?page=${p}` : `/discuss/${category.slug}`);
  const newHref = `/discuss/new?category=${encodeURIComponent(category.slug)}`;

  if (threads.length === 0) {
    return total > 0 ? (
      <ForumEmptyState icon={MessagesSquare} title="Nothing on this page">
        <p>You&apos;ve gone past the last page.</p>
        <Link href={href(1)} className={buttonVariants({ size: "sm", className: "mt-3" })}>
          Back to page 1
        </Link>
      </ForumEmptyState>
    ) : (
      <ForumEmptyState icon={MessagesSquare} title={`No threads in ${category.name} yet`}>
        <p>Start the first conversation in this category.</p>
        <Link href={newHref} className={buttonVariants({ size: "sm", className: "mt-3" })}>
          <Plus aria-hidden />
          Start a thread
        </Link>
      </ForumEmptyState>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="sr-only">Threads</h2>
      <ThreadList threads={threads} label={`Threads in ${category.name}`} />
      <Pagination page={page} pageCount={pageCount} href={href} summary={plural(total, "thread")} />
    </div>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Breadcrumbs } from "@/components/forum/breadcrumbs";
import { NewThreadForm } from "@/components/forum/new-thread-form";
import { getUser } from "@/lib/supabase/server";
import { getCategories } from "../data";
import { NewThreadSkeleton } from "../skeletons";

export const metadata: Metadata = {
  title: "New thread · Discuss · WeldRank",
  description: "Start a new discussion on WeldRank.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function NewThreadPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-3">
        <Breadcrumbs items={[{ href: "/discuss", label: "Discuss" }, { label: "New thread" }]} />
        <div>
          <h1 className="font-heading text-3xl font-bold tracking-tight">Start a thread</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask a question, share a build, or start a debate. Plain text — links are clickable.
          </p>
        </div>
      </div>
      <Suspense fallback={<NewThreadSkeleton />}>
        <NewThreadContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewThreadContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const raw = Array.isArray(sp.category) ? sp.category[0] : sp.category;
  const requested = typeof raw === "string" ? raw.toLowerCase() : undefined;

  const user = await getUser();
  if (!user) {
    const next = requested ? `/discuss/new?category=${encodeURIComponent(requested)}` : "/discuss/new";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  const categories = await getCategories();
  const defaultCategory = categories.find((c) => c.slug === requested)?.slug ?? null;

  return (
    <NewThreadForm
      categories={categories.map((c) => ({ slug: c.slug, name: c.name, description: c.description }))}
      defaultCategory={defaultCategory}
    />
  );
}

import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { ForumCategory, ForumPost, ForumThread } from "@/lib/types";
import { THREADS_PER_PAGE, isUuid } from "@/components/forum/format";

export const LATEST_LIMIT = 15;
export const HOT_LIMIT = 5;
export const REPLIES_LIMIT = 1000;

/** All categories in display order. Deduped per request. */
export const getCategories = cache(async (): Promise<ForumCategory[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_category_feed")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Failed to load forum categories: ${error.message}`);
  return (data ?? []) as ForumCategory[];
});

export const getCategory = cache(async (raw: string): Promise<ForumCategory | null> => {
  let slug: string;
  try {
    slug = decodeURIComponent(raw).toLowerCase();
  } catch {
    return null;
  }
  if (!/^[a-z0-9-]{1,40}$/.test(slug)) return null;
  const categories = await getCategories();
  return categories.find((c) => c.slug === slug) ?? null;
});

/** Hot threads; returns [] (section hidden) on error so the index still renders. */
export async function getHotThreads(): Promise<ForumThread[]> {
  await connection(); // request-time only; avoids a doomed fetch during the prerender pass
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("forum_hot_threads", { p_hours: 48, p_limit: HOT_LIMIT });
  if (error) {
    console.error("forum_hot_threads failed:", error.message);
    return [];
  }
  return (data ?? []) as ForumThread[];
}

export async function getLatestThreads(): Promise<ForumThread[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_thread_feed")
    .select("*")
    .order("last_post_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(LATEST_LIMIT);
  if (error) throw new Error(`Failed to load latest threads: ${error.message}`);
  return (data ?? []) as ForumThread[];
}

/**
 * Most recently active thread per category (for the category card previews). One small query
 * per category, in parallel; a failed lookup just leaves that card without a preview.
 */
export async function getLatestThreadByCategory(slugs: string[]): Promise<Record<string, ForumThread>> {
  const supabase = await createClient();
  const rows = await Promise.all(
    slugs.map(async (slug) => {
      const { data, error } = await supabase
        .from("forum_thread_feed")
        .select("*")
        .eq("category_slug", slug)
        .order("last_post_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle<ForumThread>();
      if (error) console.error("latest thread for category failed:", slug, error.message);
      return data;
    }),
  );
  return Object.fromEntries(rows.filter((t): t is ForumThread => t != null).map((t) => [t.category_slug, t]));
}

export async function getCategoryThreads(slug: string, page: number) {
  const supabase = await createClient();
  const from = (page - 1) * THREADS_PER_PAGE;
  const { data, count, error } = await supabase
    .from("forum_thread_feed")
    .select("*", { count: "exact" })
    .eq("category_slug", slug)
    .order("last_post_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + THREADS_PER_PAGE - 1);
  if (error) throw new Error(`Failed to load threads: ${error.message}`);
  const threads = (data ?? []) as ForumThread[];
  const total = count ?? threads.length;
  return { threads, total, pageCount: Math.max(1, Math.ceil(total / THREADS_PER_PAGE)) };
}

/** Thread by id (null for malformed or missing ids). Deduped across metadata + page. */
export const getThread = cache(async (id: string): Promise<ForumThread | null> => {
  if (!isUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("forum_thread_feed").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Failed to load thread: ${error.message}`);
  return (data as ForumThread | null) ?? null;
});

export async function getReplies(threadId: string): Promise<ForumPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("forum_post_feed")
    .select("*")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .limit(REPLIES_LIMIT);
  if (error) throw new Error(`Failed to load replies: ${error.message}`);
  return (data ?? []) as ForumPost[];
}

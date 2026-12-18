import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { WeldWithMeta } from "@/lib/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One weld_feed row by id, or null (also for malformed ids). Deduped per request. */
export const getWeld = cache(async (id: string): Promise<WeldWithMeta | null> => {
  if (!UUID_RE.test(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("weld_feed").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`Failed to load weld: ${error.message}`);
  return (data as WeldWithMeta | null) ?? null;
});

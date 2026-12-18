"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

let cached: { uid: string; promise: Promise<boolean> } | null = null;

/** public.is_admin() for the current session, deduped per user for the page's lifetime. */
async function checkIsAdmin(): Promise<boolean> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession(); // UI hint only; the DB re-checks every action
  const uid = data.session?.user.id;
  if (!uid) return false;
  if (cached?.uid !== uid) {
    const promise = (async () => {
      const { data: isAdmin, error } = await supabase.rpc("is_admin");
      return !error && isAdmin === true;
    })();
    cached = { uid, promise };
    promise.catch(() => {
      if (cached?.promise === promise) cached = null;
    });
  }
  return cached.promise;
}

/**
 * Whether the viewer is an admin, for showing admin controls in client components.
 * Convenience only: every admin action is authorised by the database (admin + AAL2).
 */
export function useIsAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let cancelled = false;
    checkIsAdmin()
      .then((v) => {
        if (!cancelled) setIsAdmin(v);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return isAdmin;
}

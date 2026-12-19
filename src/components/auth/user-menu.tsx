import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/server";
import { SignInButton } from "./sign-in-button";
import { UserMenuDropdown } from "./user-menu-dropdown";

/**
 * Header account control. Signed out → "Sign in"; signed in → @username with a
 * dropdown (Profile, Upload, Sign out). Reads the session, so it streams in
 * behind its own Suspense boundary (required with Cache Components).
 */
export async function UserMenu() {
  return (
    <Suspense fallback={<Skeleton className="h-8 w-24 rounded-lg" aria-label="Loading account" />}>
      <UserMenuInner />
    </Suspense>
  );
}

async function UserMenuInner() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return <SignInButton />;

  const [{ data: profile }, { data: isAdmin }] = await Promise.all([
    supabase
      .from("public_profiles")
      .select("username, avatar_path, weekly_score")
      .eq("id", user.id)
      .maybeSingle<{ username: string; avatar_path: string | null; weekly_score: number }>(),
    supabase.rpc("is_admin"),
  ]);

  const username =
    profile?.username ?? (user.user_metadata?.username as string | undefined) ?? user.email?.split("@")[0] ?? "account";

  return (
    <UserMenuDropdown
      username={username}
      hasProfile={Boolean(profile)}
      avatarPath={profile?.avatar_path ?? null}
      score={profile?.weekly_score ?? null}
      isAdmin={isAdmin === true}
    />
  );
}

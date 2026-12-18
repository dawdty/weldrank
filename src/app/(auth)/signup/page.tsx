import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { VotesCarryOverNote } from "@/components/auth/votes-carry-over-note";
import { safeNext } from "@/components/auth/validation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Create account · Welderrank",
  description: "Join Welderrank: vote on welds, climb the rankings, upload your best beads.",
};

export default function SignupPage(props: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AuthFormSkeleton title="Create your account" fields={4} />}>
      <SignupContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function SignupContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const raw = Array.isArray(params.next) ? params.next[0] : params.next;
  const next = safeNext(raw);

  if (await getUser()) redirect(next);

  const loginHref = next === "/" ? "/login" : `/login?next=${encodeURIComponent(next)}`;
  return (
    <AuthShell
      title="Create your account"
      description="Vote on 10 matchups and you can upload your own welds."
      footer={
        <span>
          Already have an account?{" "}
          <Link href={loginHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Sign in
          </Link>
        </span>
      }
    >
      {/^\/upload(\/|\?|$)/.test(next) && <VotesCarryOverNote />}
      <SignUpForm next={next} />
    </AuthShell>
  );
}

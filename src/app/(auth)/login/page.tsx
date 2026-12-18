import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/auth-shell";
import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { SignInForm } from "@/components/auth/sign-in-form";
import { VotesCarryOverNote } from "@/components/auth/votes-carry-over-note";
import { safeNext } from "@/components/auth/validation";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = {
  title: "Sign in · Welderrank",
  description: "Sign in to vote on welds, comment, and upload your own.",
};

export default function LoginPage(props: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<AuthFormSkeleton title="Welcome back" fields={2} />}>
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = safeNext(first(params.next));
  const error = first(params.error);

  if (await getUser()) redirect(next);

  const signupHref = next === "/" ? "/signup" : `/signup?next=${encodeURIComponent(next)}`;
  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to vote, comment and upload welds."
      footer={
        <span>
          New here?{" "}
          <Link href={signupHref} className="font-medium text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
        </span>
      }
    >
      {/^\/upload(\/|\?|$)/.test(next) && <VotesCarryOverNote />}
      <SignInForm next={next} notice={error} />
    </AuthShell>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, KeyRound } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MfaEnroll } from "@/components/admin/mfa-enroll";
import { getAdminViewer } from "@/lib/admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Admin security · WeldRank",
  robots: { index: false, follow: false },
};

export default function AdminSecurityPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
        <AdminSecurity />
      </Suspense>
    </div>
  );
}

async function AdminSecurity() {
  if (!(await getAdminViewer())) notFound();

  return (
    <>
      <Link
        href="/admin"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2 self-start text-muted-foreground")}
      >
        <ChevronLeft aria-hidden />
        Admin
      </Link>
      <header className="grid gap-1">
        <h1 className="flex items-center gap-2 font-heading text-2xl font-bold tracking-tight">
          <KeyRound className="size-6 text-primary" aria-hidden />
          Two-factor security
        </h1>
        <p className="text-sm text-muted-foreground">
          Admin actions only work on a session verified with an authenticator app, so a leaked password alone
          can&apos;t moderate.
        </p>
      </header>
      <section className="rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <MfaEnroll />
      </section>
    </>
  );
}

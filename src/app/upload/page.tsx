import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { createClient } from "@/lib/supabase/server";
import { VOTES_REQUIRED_TO_UPLOAD } from "@/lib/types";
import { getVoteProgress } from "@/lib/vote-progress";
import { UploadForm } from "@/components/upload/upload-form";
import { UploadLocked } from "@/components/upload/upload-locked";

export const metadata: Metadata = {
  title: "Upload a weld · Welderrank",
  description: "Submit a photo of your weld to the Welderrank arena.",
};

export default function UploadPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <header className="mb-8 space-y-2">
        <p className="font-mono text-xs tracking-widest text-primary uppercase">Submit</p>
        <h1 className="text-3xl font-semibold tracking-tight">Upload a weld</h1>
        <p className="text-muted-foreground">
          One clear, close photo of a bead or joint. We compress it in your browser and an AI checker confirms
          it&apos;s a weld before it goes into the arena.
        </p>
      </header>
      <Suspense fallback={<UploadSkeleton />}>
        <UploadGate />
      </Suspense>
    </div>
  );
}

async function UploadGate() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/upload");

  const voteCount = await getVoteProgress(user.id);

  if (voteCount < VOTES_REQUIRED_TO_UPLOAD) {
    return <UploadLocked voteCount={voteCount} required={VOTES_REQUIRED_TO_UPLOAD} />;
  }
  return <UploadForm />;
}

function UploadSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading upload form">
      <Skeleton className="aspect-[4/3] w-full rounded-xl" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-9 w-32" />
    </div>
  );
}

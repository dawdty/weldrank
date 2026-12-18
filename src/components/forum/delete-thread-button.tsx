"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { DeleteButton } from "./delete-button";

export function DeleteThreadButton({ threadId, categorySlug }: { threadId: string; categorySlug: string }) {
  const router = useRouter();
  return (
    <DeleteButton
      label="Delete thread"
      confirmLabel="Delete thread and all replies?"
      onConfirm={async () => {
        const { error, count } = await createClient()
          .from("forum_threads")
          .delete({ count: "exact" })
          .eq("id", threadId);
        if (error || count === 0) {
          toast.error("Couldn't delete thread", { description: error?.message ?? "It may already be gone." });
          return false;
        }
        toast.success("Thread deleted");
        router.push(`/discuss/${categorySlug}`);
        router.refresh();
        return true;
      }}
    />
  );
}

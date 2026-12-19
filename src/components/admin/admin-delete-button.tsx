"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { adminErrorMessage, useAdminRequest } from "./use-admin-request";

export type AdminDeleteType = "weld" | "comment" | "forum_thread" | "forum_post" | "badge";

const NOUN: Record<AdminDeleteType, string> = {
  weld: "weld",
  comment: "comment",
  forum_thread: "thread",
  forum_post: "reply",
  badge: "badge",
};

const REASON_MAX = 500;

/**
 * Admin-only "Remove" control: reason prompt + confirm, then POST /api/admin/delete
 * (with a 2FA step-up when the session isn't AAL2). Only render it for admins; the
 * database is what actually authorises the delete.
 */
export function AdminDeleteButton({
  type,
  id,
  onDeleted,
  redirectTo,
  className,
  compact = false,
}: {
  type: AdminDeleteType;
  id: string;
  /** Called after a successful delete (or when it was already gone). */
  onDeleted?: () => void;
  /** Navigate here after deleting (server components can't pass onDeleted). */
  redirectTo?: string;
  className?: string;
  /** Small round × instead of "Remove" (e.g. next to a profile badge). */
  compact?: boolean;
}) {
  const router = useRouter();
  const fieldId = useId();
  const { request, stepUp } = useAdminRequest();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const noun = NOUN[type];

  async function confirm() {
    if (busy) return;
    setBusy(true);
    const res = await request<{ storage_removed?: boolean }>("/api/admin/delete", {
      type,
      id,
      reason: reason.trim() || null,
    });
    setBusy(false);
    if (!res.ok && res.error !== "not_found") {
      if (res.error !== "cancelled") toast.error(`Couldn't remove ${noun}`, { description: adminErrorMessage(res.error) });
      return;
    }
    setOpen(false);
    setReason("");
    if (res.ok) {
      toast.success(`${noun[0].toUpperCase()}${noun.slice(1)} removed`);
      if (type === "weld" && res.data.storage_removed === false) {
        toast.warning("The image file couldn't be deleted from storage. Check the server logs.");
      }
    } else {
      toast(`That ${noun} was already removed.`);
    }
    onDeleted?.();
    if (redirectTo) router.push(redirectTo);
    router.refresh();
  }

  return (
    <>
      <Button
        type="button"
        size={compact ? "icon-xs" : "xs"}
        variant="ghost"
        className={cn("text-muted-foreground hover:text-destructive", compact && "size-5 rounded-full", className)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={`Remove ${noun} (admin)`}
        title={`Remove ${noun} (admin)`}
      >
        {compact ? (
          <X aria-hidden />
        ) : (
          <>
            <ShieldAlert aria-hidden />
            <span className="hidden sm:inline">Remove</span>
          </>
        )}
      </Button>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void confirm();
            }}
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>Remove this {noun}?</DialogTitle>
              <DialogDescription>
                Admin action. The {noun}
                {type === "forum_thread" ? " and all its replies are" : type === "weld" ? ", its image and its comments are" : " is"}{" "}
                {type === "badge" ? "taken off this profile permanently." : "deleted permanently."} This is recorded in the audit log.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor={`${fieldId}-reason`}>Reason (optional)</Label>
              <Textarea
                id={`${fieldId}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={REASON_MAX}
                rows={3}
                placeholder="e.g. spam, explicit content, harassment"
                className="min-h-20"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy && <Loader2 className="animate-spin" aria-hidden />}
                Remove {noun}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {stepUp}
    </>
  );
}

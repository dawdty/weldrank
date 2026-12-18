"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Loader2, ShieldOff } from "lucide-react";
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

const DURATIONS = [
  { value: "1d", label: "1 day" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "permanent", label: "Permanent" },
] as const;
type Duration = (typeof DURATIONS)[number]["value"];

/** Ban / unban for an admin viewing someone's profile. Render only for admins. */
export function BanControls({ userId, username, isBanned }: { userId: string; username: string; isBanned: boolean }) {
  return isBanned ? <UnbanButton userId={userId} username={username} /> : <BanButton userId={userId} username={username} />;
}

function BanButton({ userId, username }: { userId: string; username: string }) {
  const router = useRouter();
  const id = useId();
  const { request, stepUp } = useAdminRequest();
  const [open, setOpen] = useState(false);
  const [duration, setDuration] = useState<Duration>("7d");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    const res = await request<{ auth_ban?: string }>("/api/admin/ban", {
      userId,
      duration,
      reason: reason.trim() || null,
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error !== "cancelled") toast.error(`Couldn't ban @${username}`, { description: adminErrorMessage(res.error) });
      return;
    }
    setOpen(false);
    setReason("");
    toast.success(`@${username} is banned`);
    if (res.data.auth_ban === "failed") {
      toast.warning("Banned in the database, but blocking sign-in failed. Check the server logs.");
    }
    router.refresh();
  }

  return (
    <>
      <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
        <Ban aria-hidden />
        Ban user
      </Button>
      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="grid gap-4"
          >
            <DialogHeader>
              <DialogTitle>Ban @{username}?</DialogTitle>
              <DialogDescription>
                They won&apos;t be able to sign in, post, comment, vote or upload until the ban ends. Anonymous votes
                from their recent IPs are blocked too. Recorded in the audit log.
              </DialogDescription>
            </DialogHeader>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm font-medium">Duration</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
                {DURATIONS.map((d) => (
                  <Button
                    key={d.value}
                    type="button"
                    role="radio"
                    aria-checked={duration === d.value}
                    variant={duration === d.value ? "default" : "outline"}
                    size="sm"
                    onClick={() => setDuration(d.value)}
                  >
                    {d.label}
                  </Button>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-2">
              <Label htmlFor={`${id}-reason`}>Reason (optional)</Label>
              <Textarea
                id={`${id}-reason`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                rows={3}
                placeholder="e.g. repeated spam, harassment"
                className="min-h-20"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                {busy && <Loader2 className="animate-spin" aria-hidden />}
                Ban {DURATIONS.find((d) => d.value === duration)?.label.toLowerCase()}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {stepUp}
    </>
  );
}

/** Unban with an inline confirm. Also used in the /admin banned-users list. */
export function UnbanButton({ userId, username, className }: { userId: string; username: string; className?: string }) {
  const router = useRouter();
  const { request, stepUp } = useAdminRequest();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function unban() {
    setBusy(true);
    const res = await request<{ auth_unban?: string }>("/api/admin/unban", { userId });
    setBusy(false);
    if (!res.ok) {
      if (res.error !== "cancelled") toast.error(`Couldn't unban @${username}`, { description: adminErrorMessage(res.error) });
      return;
    }
    setConfirming(false);
    toast.success(`@${username} is unbanned`);
    if (res.data.auth_unban === "failed") {
      toast.warning("Unbanned in the database, but re-enabling sign-in failed. Check the server logs.");
    }
    router.refresh();
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      {confirming ? (
        <>
          <span className="text-xs text-muted-foreground">Unban @{username}?</span>
          <Button size="sm" disabled={busy} onClick={() => void unban()}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Unban
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
          <ShieldOff aria-hidden />
          Unban
        </Button>
      )}
      {stepUp}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Ghost "Delete" button with an inline confirm step. */
export function DeleteButton({
  label,
  confirmLabel = "Delete?",
  onConfirm,
}: {
  /** Accessible name, e.g. "Delete thread". */
  label: string;
  confirmLabel?: string;
  onConfirm: () => Promise<boolean>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!confirming) {
    return (
      <Button
        size="xs"
        variant="ghost"
        className="text-muted-foreground hover:text-destructive"
        onClick={() => setConfirming(true)}
        aria-label={label}
      >
        <Trash2 aria-hidden />
        <span className="hidden sm:inline">Delete</span>
      </Button>
    );
  }

  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <span className="text-xs text-muted-foreground">{confirmLabel}</span>
      <Button
        size="xs"
        variant="destructive"
        disabled={busy}
        autoFocus
        onClick={async () => {
          setBusy(true);
          const ok = await onConfirm();
          setBusy(false);
          if (ok) setConfirming(false);
        }}
      >
        {busy && <Loader2 className="animate-spin" aria-hidden />}
        Delete
      </Button>
      <Button size="xs" variant="ghost" disabled={busy} onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </div>
  );
}

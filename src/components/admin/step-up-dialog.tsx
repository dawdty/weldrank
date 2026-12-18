"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

type State =
  | { kind: "loading" }
  | { kind: "no-factor" }
  | { kind: "ready"; factorId: string }
  | { kind: "error"; message: string };

/**
 * Step-up prompt: verifies a 6-digit TOTP code (mfa.challenge + mfa.verify) so the session
 * becomes AAL2, which the admin RPCs require. Calls onVerified once the session is upgraded.
 */
export function StepUpDialog({
  open,
  onOpenChange,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVerified: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        {open && <StepUpForm onVerified={onVerified} onCancel={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function StepUpForm({ onVerified, onCancel }: { onVerified: () => void; onCancel: () => void }) {
  const supabase = useMemo(() => createClient(), []);
  const id = useId();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (listError) {
        setState({ kind: "error", message: listError.message });
        return;
      }
      const factor = data.totp.find((f) => f.status === "verified");
      setState(factor ? { kind: "ready", factorId: factor.id } : { kind: "no-factor" });
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  async function verify() {
    if (state.kind !== "ready" || busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: challengeError, data: challenge } = await supabase.auth.mfa.challenge({ factorId: state.factorId });
    if (challengeError || !challenge) {
      setBusy(false);
      setError(challengeError?.message ?? "Couldn't start verification. Try again.");
      return;
    }
    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: state.factorId,
      challengeId: challenge.id,
      code,
    });
    setBusy(false);
    if (verifyError) {
      setCode("");
      setError("That code didn't work. Wait for the next code and try again.");
      return;
    }
    onVerified();
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void verify();
      }}
      className="grid gap-4"
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ShieldCheck className="size-4 text-primary" aria-hidden />
          Verify it&apos;s you
        </DialogTitle>
        <DialogDescription>
          Admin actions need two-factor verification. Enter the code from your authenticator app.
        </DialogDescription>
      </DialogHeader>

      {state.kind === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Checking your authenticator…
        </p>
      )}
      {state.kind === "error" && <p className="text-sm text-destructive">{state.message}</p>}
      {state.kind === "no-factor" && (
        <p className="text-sm text-muted-foreground">
          You haven&apos;t set up an authenticator yet.{" "}
          <Link href="/admin/security" className="font-medium text-primary underline-offset-4 hover:underline">
            Set one up
          </Link>{" "}
          before using admin tools.
        </p>
      )}
      {state.kind === "ready" && (
        <div className="grid gap-2">
          <Label htmlFor={`${id}-code`}>6-digit code</Label>
          <Input
            id={`${id}-code`}
            value={code}
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
              if (error) setError(null);
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            placeholder="123456"
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="font-mono tracking-[0.3em]"
          />
          {error && (
            <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        {state.kind === "no-factor" ? (
          <Link href="/admin/security" className={buttonVariants()}>
            Set up 2FA
          </Link>
        ) : (
          <Button type="submit" disabled={busy || state.kind !== "ready" || code.length !== 6}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Verify
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}

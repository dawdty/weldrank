"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";

type Factor = { id: string; friendly_name?: string; status: string; created_at: string };
type Enrollment = { factorId: string; qrCode: string; secret: string };

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

/**
 * TOTP enrollment for admins: mfa.enroll → QR code (SVG data URI) + secret →
 * mfa.challengeAndVerify. A verified factor lets the session step up to AAL2, which every
 * admin RPC requires.
 */
export function MfaEnroll() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const id = useId();
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data, error: listError }, { data: aal }] = await Promise.all([
      supabase.auth.mfa.listFactors(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    ]);
    if (listError) {
      setError(listError.message);
      setFactors([]);
      return;
    }
    setFactors(data.all.filter((f) => f.factor_type === "totp"));
    setLevel(aal?.currentLevel ?? null);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  const verified = factors?.filter((f) => f.status === "verified") ?? [];

  async function startEnroll() {
    setBusy(true);
    setError(null);
    // Leftover unverified factors from an abandoned attempt would block a new enrollment.
    for (const f of factors ?? []) {
      if (f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: `WeldRank admin ${new Date().toISOString().slice(0, 16)}`,
    });
    setBusy(false);
    if (enrollError || !data) {
      setError(enrollError?.message ?? "Couldn't start enrollment.");
      return;
    }
    setEnrollment({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
  }

  async function verify() {
    if (!enrollment || busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({ factorId: enrollment.factorId, code });
    setBusy(false);
    if (verifyError) {
      setCode("");
      setError("That code didn't work. Check the time on your phone and try the next code.");
      return;
    }
    setEnrollment(null);
    setCode("");
    toast.success("Authenticator enabled. This session is now verified.");
    await load();
    router.refresh();
  }

  if (factors === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
      </p>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">This session:</span>
        {level === "aal2" ? (
          <Badge>
            <ShieldCheck aria-hidden /> Verified (AAL2)
          </Badge>
        ) : (
          <Badge variant="outline">Password only (AAL1)</Badge>
        )}
      </div>

      {verified.length > 0 && (
        <ul className="grid gap-2">
          {verified.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-lg bg-muted/40 px-3 py-2 text-sm ring-1 ring-foreground/5">
              <CheckCircle2 className="size-4 text-primary" aria-hidden />
              <span className="font-medium">{f.friendly_name ?? "Authenticator app"}</span>
              <span className="text-xs text-muted-foreground">added {dateFormat.format(new Date(f.created_at))}</span>
            </li>
          ))}
        </ul>
      )}

      {verified.length === 0 && !enrollment && (
        <div className="grid gap-3">
          <p className="text-sm text-muted-foreground">
            No authenticator yet. Admin actions are blocked until you add one (Google Authenticator, 1Password, Authy…).
          </p>
          <div>
            <Button onClick={() => void startEnroll()} disabled={busy}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
              Set up authenticator
            </Button>
          </div>
        </div>
      )}

      {enrollment && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
          className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
        >
          <p className="text-sm">1. Scan this QR code with your authenticator app.</p>
          {/* QR codes need a light quiet zone to scan, whatever the theme. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG data URI from Supabase Auth */}
          <img
            src={enrollment.qrCode}
            alt="QR code for your authenticator app"
            width={200}
            height={200}
            className="size-50 rounded-lg bg-white p-2"
          />
          <div className="grid gap-1 text-sm">
            <span className="text-muted-foreground">Can&apos;t scan? Enter this secret instead:</span>
            <code className="font-mono text-xs break-all select-all">{enrollment.secret}</code>
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-code`}>2. Enter the 6-digit code it shows</Label>
            <Input
              id={`${id}-code`}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                if (error) setError(null);
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className="max-w-40 font-mono tracking-[0.3em]"
              aria-invalid={Boolean(error) || undefined}
            />
          </div>
          <div>
            <Button type="submit" disabled={busy || code.length !== 6}>
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              Verify and enable
            </Button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

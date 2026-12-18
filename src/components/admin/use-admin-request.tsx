"use client";

import { useCallback, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { StepUpDialog } from "./step-up-dialog";

export type AdminResult<T = Record<string, unknown>> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

const MESSAGES: Record<string, string> = {
  forbidden: "You're not allowed to do that.",
  mfa_required: "Two-factor verification is required for admin actions.",
  cannot_ban_admin: "Admins can't be banned.",
  not_found: "It's already gone.",
  unauthorized: "Your session expired. Sign in again.",
  invalid_reason: "The reason is too long (500 characters max).",
  invalid_until: "That ban end date is in the past.",
  cancelled: "Verification cancelled.",
};

export function adminErrorMessage(error: string) {
  return MESSAGES[error] ?? "Something went wrong. Try again.";
}

/**
 * POSTs to /api/admin/*, stepping the session up to AAL2 first when needed:
 * proactively when getAuthenticatorAssuranceLevel() says aal1, and again if the server
 * answers 401 { error: "mfa_required" }. Render `stepUp` somewhere in the tree.
 */
export function useAdminRequest() {
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  }, []);

  const stepUpNow = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOpen(true);
      }),
    [],
  );

  const request = useCallback(
    async <T = Record<string, unknown>,>(path: string, body: unknown): Promise<AdminResult<T>> => {
      const { data: aal } = await createClient().auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal?.currentLevel !== "aal2" && !(await stepUpNow())) {
        return { ok: false, status: 401, error: "cancelled" };
      }
      for (let attempt = 0; ; attempt++) {
        let res: Response;
        try {
          res = await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            cache: "no-store",
          });
        } catch {
          return { ok: false, status: 0, error: "network_error" };
        }
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (res.ok) return { ok: true, data: data as T };
        const error = typeof data.error === "string" ? data.error : "server_error";
        if (res.status === 401 && error === "mfa_required" && attempt === 0) {
          if (!(await stepUpNow())) return { ok: false, status: 401, error: "cancelled" };
          continue;
        }
        return { ok: false, status: res.status, error };
      }
    },
    [stepUpNow],
  );

  const stepUp = (
    <StepUpDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) settle(false);
      }}
      onVerified={() => settle(true)}
    />
  );

  return { request, stepUp, stepUpNow };
}

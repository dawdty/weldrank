"use client";

import { useActionState } from "react";
import { AlertCircle, Loader2, LogIn } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { signIn, type AuthFormState } from "@/app/(auth)/actions";
import { FormField, describedBy } from "./form-field";
import { PasswordInput } from "./password-input";
import { ResendConfirmation } from "./resend-confirmation";

const NOTICES: Record<string, string> = {
  link_expired: "That confirmation link has expired. Sign in, or request a new link below.",
  link_invalid: "That link is invalid or was already used. Try signing in.",
  auth_required: "Sign in to continue.",
};

export function SignInForm({ next, notice }: { next: string; notice?: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signIn, { status: "idle" });
  const errors = state.fieldErrors ?? {};
  const banner = state.message ?? (state.status === "idle" && notice ? NOTICES[notice] : undefined);

  return (
    <div className="grid gap-4">
      <form action={action} className="grid gap-4" noValidate>
        <input type="hidden" name="next" value={next} />
        {banner && (
          <Alert variant={state.status === "error" ? "destructive" : "default"}>
            <AlertCircle />
            <AlertDescription>{banner}</AlertDescription>
          </Alert>
        )}
        <FormField id="email" label="Email" error={errors.email}>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@shop.com"
            required
            defaultValue={state.values?.email}
            key={state.values?.email}
            aria-invalid={Boolean(errors.email) || undefined}
            aria-describedby={describedBy("email", errors.email)}
          />
        </FormField>
        <FormField id="password" label="Password" error={errors.password}>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            required
            aria-invalid={Boolean(errors.password) || undefined}
            aria-describedby={describedBy("password", errors.password)}
          />
        </FormField>
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <LogIn />}
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      {state.unconfirmedEmail && <ResendConfirmation email={state.unconfirmedEmail} next={next} />}
    </div>
  );
}

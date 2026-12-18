"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Check, Circle, Loader2, MailCheck, UserPlus } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { signUp, type AuthFormState } from "@/app/(auth)/actions";
import { FormField, describedBy } from "./form-field";
import { PasswordInput } from "./password-input";
import { ResendConfirmation } from "./resend-confirmation";
import { PASSWORD_RULES, USERNAME_RE, fieldErrors, signUpSchema, type FieldErrors } from "./validation";

export function SignUpForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(signUp, { status: "idle" });
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState(state.values?.username ?? "");
  const [clientErrors, setClientErrors] = useState<FieldErrors | null>(null);

  if (state.status === "confirm" && state.unconfirmedEmail) {
    return (
      <div className="grid gap-4 text-center">
        <Alert>
          <MailCheck />
          <AlertTitle>Check your email</AlertTitle>
          <AlertDescription>
            We sent a confirmation link to <span className="font-medium text-foreground">{state.unconfirmedEmail}</span>.
            Open it on this device to activate your account and start voting.
          </AlertDescription>
        </Alert>
        <ResendConfirmation email={state.unconfirmedEmail} next={next} />
      </div>
    );
  }

  // Client-side errors win until the next server response.
  const errors = clientErrors ?? state.fieldErrors ?? {};
  const usernameOk = USERNAME_RE.test(username);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    const parsed = signUpSchema.safeParse(Object.fromEntries(new FormData(e.currentTarget)));
    if (!parsed.success) {
      e.preventDefault();
      setClientErrors(fieldErrors(parsed.error));
      return;
    }
    setClientErrors(null);
  }

  return (
    <form action={action} onSubmit={onSubmit} className="grid gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === "error" && state.message && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      )}

      <FormField
        id="username"
        label="Username"
        error={errors.username}
        hint="3–24 characters: lowercase letters, numbers, underscores."
      >
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">
            @
          </span>
          <Input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={24}
            placeholder="bead_runner"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, "_"))}
            className="pl-6 font-mono"
            aria-invalid={Boolean(errors.username) || undefined}
            aria-describedby={describedBy("username", errors.username, true)}
          />
          {usernameOk && !errors.username && (
            <Check aria-hidden className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-primary" />
          )}
        </div>
      </FormField>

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

      <FormField
        id="password"
        label="Password"
        error={errors.password}
        hint={
          <ul className="grid gap-1" aria-label="Password requirements">
            {PASSWORD_RULES.map((rule) => {
              const ok = rule.test(password);
              return (
                <li key={rule.id} className={cn("flex items-center gap-1.5 transition-colors", ok && "text-primary")}>
                  {ok ? <Check aria-hidden className="size-3" /> : <Circle aria-hidden className="size-3" />}
                  {rule.label}
                  <span className="sr-only">{ok ? "(met)" : "(not met)"}</span>
                </li>
              );
            })}
          </ul>
        }
      >
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          required
          maxLength={72}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={Boolean(errors.password) || undefined}
          aria-describedby={describedBy("password", errors.password, true)}
        />
      </FormField>

      <FormField id="confirmPassword" label="Confirm password" error={errors.confirmPassword}>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          required
          maxLength={72}
          aria-invalid={Boolean(errors.confirmPassword) || undefined}
          aria-describedby={describedBy("confirmPassword", errors.confirmPassword)}
        />
      </FormField>

      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <UserPlus />}
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        We use your approximate location (city level, from your IP) to show where welders are from. Your IP
        address itself is never stored.
      </p>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resendConfirmation, type AuthFormState } from "@/app/(auth)/actions";

export function ResendConfirmation({ email, next }: { email: string; next: string }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(resendConfirmation, {
    status: "idle",
  });
  return (
    <form action={action} className="flex flex-col items-center gap-2">
      <input type="hidden" name="email" value={email} />
      <input type="hidden" name="next" value={next} />
      <Button type="submit" variant="outline" size="sm" disabled={pending || state.status === "resent"}>
        {pending ? <Loader2 className="animate-spin" /> : <MailCheck />}
        {state.status === "resent" ? "Email sent" : "Resend confirmation email"}
      </Button>
      <p aria-live="polite" className="text-xs text-muted-foreground">
        {state.status === "error" ? state.message : state.status === "resent" ? "Check your inbox (and spam folder)." : null}
      </p>
    </form>
  );
}

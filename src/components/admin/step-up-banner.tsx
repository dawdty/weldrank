"use client";

import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useAdminRequest } from "./use-admin-request";

/** Shown on /admin when the session is AAL1: admin data is hidden until the user verifies 2FA. */
export function StepUpBanner() {
  const router = useRouter();
  const { stepUp, stepUpNow } = useAdminRequest();
  return (
    <Alert>
      <ShieldAlert aria-hidden />
      <AlertTitle>Two-factor verification required</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>The audit log, ban list and every admin action need a session verified with your authenticator app.</p>
        <div>
          <Button
            size="sm"
            onClick={async () => {
              if (await stepUpNow()) router.refresh();
            }}
          >
            Verify now
          </Button>
        </div>
      </AlertDescription>
      {stepUp}
    </Alert>
  );
}

import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** Small "Admin" marker shown next to an admin's username on their profile. */
export function AdminBadge({ className }: { className?: string }) {
  return (
    <Badge variant="default" className={cn("gap-1", className)} title="Site admin">
      <ShieldCheck aria-hidden />
      Admin
    </Badge>
  );
}

/** "Banned" marker for profiles with an active ban. */
export function BannedBadge({ className }: { className?: string }) {
  return (
    <Badge variant="destructive" className={className} title="This account is suspended">
      Banned
    </Badge>
  );
}

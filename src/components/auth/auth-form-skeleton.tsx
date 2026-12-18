import { Skeleton } from "@/components/ui/skeleton";
import { AuthShell } from "./auth-shell";

export function AuthFormSkeleton({ title, fields }: { title: string; fields: number }) {
  return (
    <AuthShell title={title} description="Loading…" footer={<Skeleton className="h-4 w-40" />}>
      <div className="grid gap-4" aria-busy="true" aria-label="Loading form">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="grid gap-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
        <Skeleton className="h-9 w-full" />
      </div>
    </AuthShell>
  );
}

import {
  Briefcase,
  Coffee,
  GraduationCap,
  Hammer,
  LifeBuoy,
  MessagesSquare,
  ShieldCheck,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  welding: Zap,
  gear: Wrench,
  jobs: Briefcase,
  projects: Hammer,
  certification: GraduationCap,
  safety: ShieldCheck,
  "off-topic": Coffee,
  support: LifeBuoy,
};

export function CategoryIcon({ slug, className }: { slug: string; className?: string }) {
  const Icon = ICONS[slug] ?? MessagesSquare;
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

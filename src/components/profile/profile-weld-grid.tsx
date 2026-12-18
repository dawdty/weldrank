"use client";

import { useRouter } from "next/navigation";
import { WeldCard } from "@/components/weld/weld-card";
import type { WeldWithMeta } from "@/lib/types";

export function ProfileWeldGrid({ welds }: { welds: WeldWithMeta[] }) {
  const router = useRouter();
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {welds.map((weld) => (
        <li key={weld.id} onMouseEnter={() => router.prefetch(`/weld/${weld.id}`)}>
          <WeldCard
            weld={weld}
            variant="ranking"
            commentsMode="none"
            onSelect={() => router.push(`/weld/${weld.id}`)}
          />
        </li>
      ))}
    </ul>
  );
}

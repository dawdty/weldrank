import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { WeldCard } from "@/components/weld/weld-card";
import { buttonVariants } from "@/components/ui/button";
import { formatScore, weldImageUrl } from "@/lib/welds";
import { cn } from "@/lib/utils";
import { getWeld } from "./data";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const weld = await getWeld(id);
  if (!weld) return { title: "Weld not found · Weldrank" };
  const title = `${weld.title} by @${weld.username} · Weldrank`;
  const description = `Score ${formatScore(weld.score)} · ${weld.wins}W–${weld.losses}L${
    weld.tags.length ? ` · ${weld.tags.join(", ")}` : ""
  }`;
  const image = {
    url: weldImageUrl(weld.image_path),
    width: weld.width ?? undefined,
    height: weld.height ?? undefined,
    alt: weld.title,
  };
  return {
    title,
    description,
    openGraph: { title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

// Awaiting params here is covered by the segment's loading.tsx Suspense boundary.
export default async function WeldPage({ params }: Props) {
  const { id } = await params;
  const weld = await getWeld(id);
  if (!weld) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 sm:px-6 sm:py-8">
      <Link
        href="/rankings"
        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2 self-start text-muted-foreground")}
      >
        <ChevronLeft aria-hidden />
        Rankings
      </Link>
      <WeldCard weld={weld} variant="detail" commentsMode="expanded" priority />
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Flame } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

const DESCRIPTION =
  "WeldRank is a free head-to-head weld ranking site. Vote on which of two real weld photos is better, upload your own MIG, TIG and stick welds, climb the weekly leaderboard and talk shop with other welders.";

export const metadata: Metadata = {
  title: "About WeldRank · Head-to-head weld rankings",
  description: DESCRIPTION,
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About WeldRank",
    description: DESCRIPTION,
    url: "/about",
    siteName: "WeldRank",
    type: "website",
  },
};

export default function AboutPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "WeldRank",
    url: "https://www.weldrank.xyz",
    description: DESCRIPTION,
  };

  return (
    <article className="mx-auto flex w-full max-w-4xl flex-col gap-12 px-4 py-10 sm:px-6 sm:py-14">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <header className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-12 items-center justify-center rounded-xl bg-primary/15 ring-1 ring-primary/30">
          <Flame className="size-6 text-primary" aria-hidden />
        </span>
        <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
          About <span className="text-primary">WeldRank</span>
        </h1>
        <p className="max-w-2xl text-base text-muted-foreground sm:text-lg">
          WeldRank is a head-to-head ranking site for welds. Welders, students and fabricators vote on which of two
          real weld photos is better, and every vote moves the rankings. Post your own MIG, TIG and stick welds, climb
          the weekly leaderboard, and build an all-time score that shows how your work holds up.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/" className={buttonVariants({ size: "lg" })}>
            Start voting
          </Link>
          <Link href="/rankings" className={buttonVariants({ variant: "outline", size: "lg" })}>
            See the rankings
          </Link>
        </div>
      </header>

      <section aria-labelledby="why-heading" className="grid gap-3">
        <h2 id="why-heading" className="font-heading text-2xl font-semibold">
          Why rank welds?
        </h2>
        <div className="grid gap-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
          <p>
            Getting honest feedback on your welds is hard outside a shop or classroom. WeldRank puts your work in front
            of many eyes at once: instead of a single opinion, each weld earns a score from many independent
            comparisons, which makes it a useful gut check on whether your bead profile, travel speed and heat
            settings are where they should be.
          </p>
          <p>
            Comparing two welds side by side is also one of the fastest ways to train your eye. After a few dozen votes
            you start noticing the details inspectors look for, like consistent ripples, even tie-in at the toes, no
            undercut, and no porosity or cold lap.
          </p>
        </div>
      </section>
    </article>
  );
}

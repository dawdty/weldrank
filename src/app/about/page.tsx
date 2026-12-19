import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Flame, MessagesSquare, ShieldCheck, Swords, Trophy, Upload } from "lucide-react";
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

const SECTIONS = [
  {
    icon: Swords,
    title: "Vote in the arena",
    body: "Two welds appear side by side. Pick the better one by clicking it or pressing ← / →. Judge bead consistency, penetration, undercut, porosity, spatter and overall cleanliness. Every vote moves both welds' scores.",
  },
  {
    icon: CalendarClock,
    title: "Weekly rankings",
    body: "The rankings page shows this week's welds and welders, ordered by score, with a countdown to the Saturday night reset. Your weekly score is the sum of your welds' scores for the week.",
  },
  {
    icon: Trophy,
    title: "All-time score",
    body: "When the week ends, your weekly score is banked into your all-time score, shown next to your profile. Good weeks add to it, bad weeks subtract, so it reflects your track record over time.",
  },
  {
    icon: Upload,
    title: "Upload your welds",
    body: "After 10 votes you can post your own welds and see how they stack up against welders everywhere. Uploads are checked automatically to make sure they're real weld photos, and the same image can't be posted twice.",
  },
  {
    icon: MessagesSquare,
    title: "Discuss",
    body: "The forum covers technique, gear, jobs, projects and certification. Ask why your root pass has porosity, compare machines, or share what you're building.",
  },
  {
    icon: ShieldCheck,
    title: "Fair play",
    body: "Votes are rate limited, uploads are screened, and moderators can remove content and ban accounts that game the rankings or break the rules.",
  },
];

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

      <section aria-labelledby="how-heading" className="grid gap-5">
        <h2 id="how-heading" className="font-heading text-2xl font-semibold">
          How WeldRank works
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {SECTIONS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex gap-3.5 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-primary ring-1 ring-foreground/10">
                <Icon className="size-4.5" aria-hidden />
              </span>
              <div>
                <h3 className="font-heading font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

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

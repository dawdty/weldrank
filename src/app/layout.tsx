import type { Metadata } from "next";
import { Oxanium, Fira_Code } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { SiteHeader } from "@/components/site-header";
import { PresenceProvider } from "@/components/presence/presence-provider";
import "./globals.css";

const oxanium = Oxanium({ variable: "--font-oxanium", subsets: ["latin"] });
const firaCode = Fira_Code({ variable: "--font-fira-code", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://www.weldrank.xyz"),
  title: "WeldRank · Head-to-head weld rankings",
  description:
    "Vote on which of two real weld photos is better, upload your own MIG, TIG and stick welds, and climb the weekly WeldRank leaderboard.",
  applicationName: "WeldRank",
  openGraph: { siteName: "WeldRank", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`dark ${oxanium.variable} ${firaCode.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <TooltipProvider>
          <PresenceProvider>
            <SiteHeader />
            <main className="flex-1">{children}</main>
          </PresenceProvider>
          <Toaster richColors position="top-center" />
        </TooltipProvider>
      </body>
    </html>
  );
}

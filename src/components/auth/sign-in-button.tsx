"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogIn } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** "Sign in" link that brings the user back to the current page afterwards. */
export function SignInButton() {
  const pathname = usePathname();
  const href =
    !pathname || pathname === "/" || /^\/(login|signup)/.test(pathname)
      ? "/login"
      : `/login?next=${encodeURIComponent(pathname)}`;
  return (
    <Link href={href} className={buttonVariants({ size: "sm" })} aria-label="Sign in">
      <LogIn />
      <span className="hidden sm:inline">Sign in</span>
    </Link>
  );
}

"use client";

import { useRef } from "react";
import Link from "next/link";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronDown, LogOut, Upload, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const itemClass =
  "relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground focus:bg-accent focus:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export function UserMenuDropdown({ username, hasProfile }: { username: string; hasProfile: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const initial = username.charAt(0).toUpperCase();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="sm" className="gap-2 pr-1.5 pl-1" aria-label={`Account menu for @${username}`} />}
        >
          <span
            aria-hidden
            className="flex size-6 items-center justify-center rounded-md bg-primary/15 font-mono text-xs font-semibold text-primary"
          >
            {initial}
          </span>
          <span className="max-w-32 truncate font-mono text-sm">@{username}</span>
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Signed in as @{username}</DropdownMenuLabel>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          {hasProfile && (
            <MenuPrimitive.LinkItem
              closeOnClick
              className={itemClass}
              render={<Link href={`/u/${encodeURIComponent(username)}`} />}
            >
              <User />
              Profile
            </MenuPrimitive.LinkItem>
          )}
          <MenuPrimitive.LinkItem closeOnClick className={itemClass} render={<Link href="/upload" />}>
            <Upload />
            Upload a weld
          </MenuPrimitive.LinkItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => formRef.current?.requestSubmit()}>
            <LogOut />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={formRef} action="/auth/signout" method="post" hidden />
    </>
  );
}

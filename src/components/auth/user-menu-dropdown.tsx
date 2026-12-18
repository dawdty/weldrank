"use client";

import { useRef } from "react";
import Link from "next/link";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import { ChevronDown, LogOut, ShieldCheck, Upload, User } from "lucide-react";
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
import { UserAvatar } from "@/components/profile/user-avatar";
import { UserScore } from "@/components/weld/user-score";

const itemClass =
  "relative flex cursor-default items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground focus:bg-accent focus:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

export function UserMenuDropdown({
  username,
  hasProfile,
  avatarPath = null,
  score = null,
  isAdmin = false,
}: {
  username: string;
  hasProfile: boolean;
  avatarPath?: string | null;
  /** Weldrank score (sum of the user's weld scores); null when there is no profile row. */
  score?: number | null;
  /** Server-checked is_admin(); only admins get the "Admin" item. */
  isAdmin?: boolean;
}) {
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="sm" className="gap-2 pr-1.5 pl-1" aria-label={`Account menu for @${username}`} />}
        >
          <UserAvatar username={username} avatarPath={avatarPath} size={24} />
          <span className="hidden max-w-32 truncate font-mono text-sm sm:inline">@{username}</span>
          {score != null && <UserScore score={score} separator={false} className="-ml-1 max-sm:hidden" />}
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              Signed in as @{username}
              {score != null && <UserScore score={score} className="ml-1 align-middle" />}
            </DropdownMenuLabel>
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
          {isAdmin && (
            <MenuPrimitive.LinkItem closeOnClick className={itemClass} render={<Link href="/admin" />}>
              <ShieldCheck />
              Admin
            </MenuPrimitive.LinkItem>
          )}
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

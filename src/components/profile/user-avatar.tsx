// STUB — owned by the avatar agent. Round avatar with initial fallback.
import { cn } from "@/lib/utils";

export type UserAvatarProps = {
  username: string;
  avatarPath: string | null | undefined;
  /** rendered size in px (image is always 250x250 source) */
  size?: number;
  className?: string;
};

export function UserAvatar({ username, size = 32, className }: UserAvatarProps) {
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-xs", className)}
      style={{ width: size, height: size }}
    >
      {username.slice(0, 1).toUpperCase()}
    </span>
  );
}

import { avatarUrl } from "@/lib/welds";
import { cn } from "@/lib/utils";

export type UserAvatarProps = {
  username: string;
  avatarPath: string | null | undefined;
  /** rendered size in px (image is always 250x250 source) */
  size?: number;
  className?: string;
};

// Full class strings so Tailwind picks them up. Theme tokens only.
const FALLBACK_TONES = [
  "bg-chart-1/20 text-chart-1",
  "bg-chart-2/20 text-chart-2",
  "bg-chart-3/20 text-chart-3",
  "bg-chart-5/25 text-chart-5",
  "bg-primary/15 text-primary",
  "bg-accent text-accent-foreground",
] as const;

/** Stable small hash (FNV-1a) so a username always gets the same tone. */
function toneFor(username: string) {
  let h = 0x811c9dc5;
  const key = username.toLowerCase();
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return FALLBACK_TONES[(h >>> 0) % FALLBACK_TONES.length];
}

/**
 * Round profile picture with an initial-letter fallback. Hook-free, so it renders
 * in server and client components alike. The box has a fixed size (no layout
 * shift); the initial sits underneath the lazily loaded image, so it shows while
 * loading and when there is no photo. The fallback initial is decorative (the
 * username is always shown next to it); the photo carries alt="@username".
 */
export function UserAvatar({ username, avatarPath, size = 32, className }: UserAvatarProps) {
  const initial = (username.match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase();
  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full align-middle font-heading leading-none font-semibold ring-1 ring-foreground/10 select-none",
        toneFor(username),
        className,
      )}
      style={{ width: size, height: size, minWidth: size, fontSize: Math.max(9, Math.round(size * 0.42)) }}
    >
      <span aria-hidden>{initial}</span>
      {avatarPath && (
        // eslint-disable-next-line @next/next/no-img-element -- Supabase storage host isn't in next.config images; source is already 250×250 webp
        <img
          src={avatarUrl(avatarPath)}
          alt={`@${username}`}
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 size-full rounded-full object-cover text-[0px] text-transparent"
        />
      )}
    </span>
  );
}

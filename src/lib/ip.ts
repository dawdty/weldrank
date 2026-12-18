import "server-only";
import { createHash } from "node:crypto";

/**
 * Client IP from proxy headers. On Vercel, x-forwarded-for is set by the edge
 * (client-supplied values are overwritten), so its first hop is trustworthy there.
 */
export function getClientIp(h: Headers): string | null {
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return h.get("x-real-ip")?.trim() || null;
}

/** Salted SHA-256 of the IP. Raw IPs are never stored. */
export function hashIp(ip: string): string {
  const salt = process.env.IP_HASH_SALT;
  if (!salt) throw new Error("IP_HASH_SALT is not set");
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex");
}

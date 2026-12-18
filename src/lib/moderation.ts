import "server-only";
import { z } from "zod";
import type { ModerationResult } from "@/lib/types";

/**
 * Client for the explicit-image moderation service (siglip-service/ in
 * SERVICE_MODE=moderation, see CONTRACT.md "Moderation service").
 * Env: MODERATION_SERVICE_URL (e.g. https://siglip.example.com), MODERATION_API_KEY.
 */

const TIMEOUT_MS = 15_000;

const moderationResultSchema = z.object({
  allowed: z.boolean(),
  explicit_score: z.number().min(0).max(1),
  flags: z.array(z.object({ label: z.string().trim().min(1).max(64), score: z.number() })).max(50),
  model: z.string(),
}) satisfies z.ZodType<ModerationResult>;

export type ModerationErrorKind = "unconfigured" | "unavailable" | "rejected_input" | "bad_response";

export class ModerationError extends Error {
  constructor(
    public readonly kind: ModerationErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ModerationError";
  }
}

/**
 * Screen a (server re-encoded) avatar. Throws ModerationError when the service
 * can't give a verdict; callers must then refuse the upload (never accept
 * unscreened images).
 */
export async function classifyAvatar(image: Buffer | Uint8Array, contentType = "image/webp"): Promise<ModerationResult> {
  const baseUrl = process.env.MODERATION_SERVICE_URL;
  const apiKey = process.env.MODERATION_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new ModerationError("unconfigured", "MODERATION_SERVICE_URL / MODERATION_API_KEY are not set");
  }

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(image)], { type: contentType }), "avatar.webp");

  let res: Response;
  try {
    res = await fetch(new URL("/moderate", baseUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ModerationError("unavailable", timedOut ? "Moderation service timed out" : "Moderation service unreachable");
  }

  if (res.status === 413 || res.status === 415) {
    throw new ModerationError("rejected_input", `Moderation service rejected the image (${res.status})`, res.status);
  }
  if (!res.ok) {
    // 401 (bad key) is a config problem, 5xx an outage: both mean "no verdict".
    throw new ModerationError("unavailable", `Moderation service responded ${res.status}`, res.status);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ModerationError("bad_response", "Moderation service returned non-JSON");
  }
  const parsed = moderationResultSchema.safeParse(json);
  if (!parsed.success) {
    throw new ModerationError("bad_response", `Moderation response failed validation: ${parsed.error.message}`);
  }
  return parsed.data;
}

import "server-only";
import { z } from "zod";
import type { SiglipResult } from "@/lib/types";

/**
 * Client for the SigLIP 2 weld classifier (siglip-service/, see CONTRACT.md).
 * Env: SIGLIP_SERVICE_URL (e.g. https://siglip.example.com), SIGLIP_API_KEY.
 */

const TIMEOUT_MS = 20_000;

const siglipResultSchema = z.object({
  is_weld: z.boolean(),
  weld_confidence: z.number().min(0).max(1),
  tags: z
    .array(z.object({ label: z.string().trim().toLowerCase().min(1).max(32), score: z.number() }))
    .max(50),
  model: z.string(),
}) satisfies z.ZodType<SiglipResult>;

export type SiglipErrorKind = "unconfigured" | "unavailable" | "rejected_input" | "bad_response";

export class SiglipError extends Error {
  constructor(
    public readonly kind: SiglipErrorKind,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "SiglipError";
  }
}

/**
 * Classify an image. Throws SiglipError when the service can't give a verdict;
 * callers must then refuse the upload (never accept unverified images).
 */
export async function classifyWeld(image: Buffer | Uint8Array, contentType = "image/webp"): Promise<SiglipResult> {
  const baseUrl = process.env.SIGLIP_SERVICE_URL;
  const apiKey = process.env.SIGLIP_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new SiglipError("unconfigured", "SIGLIP_SERVICE_URL / SIGLIP_API_KEY are not set");
  }

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(image)], { type: contentType }), "weld.webp");

  let res: Response;
  try {
    res = await fetch(new URL("/classify", baseUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new SiglipError("unavailable", timedOut ? "SigLIP service timed out" : "SigLIP service unreachable");
  }

  if (res.status === 413 || res.status === 415) {
    throw new SiglipError("rejected_input", `SigLIP rejected the image (${res.status})`, res.status);
  }
  if (!res.ok) {
    // 401 (bad key) is a config problem, 5xx an outage: both mean "no verdict".
    throw new SiglipError("unavailable", `SigLIP service responded ${res.status}`, res.status);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new SiglipError("bad_response", "SigLIP returned non-JSON");
  }
  const parsed = siglipResultSchema.safeParse(json);
  if (!parsed.success) {
    throw new SiglipError("bad_response", `SigLIP response failed validation: ${parsed.error.message}`);
  }

  // Normalise tags: dedupe, keep service order (joint type first), cap at 8.
  const seen = new Set<string>();
  const tags = parsed.data.tags.filter((t) => (seen.has(t.label) ? false : (seen.add(t.label), true))).slice(0, 8);
  return { ...parsed.data, tags };
}

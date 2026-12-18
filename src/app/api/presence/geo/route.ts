import { NextResponse } from "next/server";
import { parseVercelGeoHeaders } from "@/lib/geo";

/** Coarsen to a 0.5° grid (~50 km) so the public presence map never reveals a precise position. */
const coarse = (n: number | null) => (n == null ? null : Math.round(n * 2) / 2);

/**
 * GET /api/presence/geo → { lat, lon } (coarse, or nulls when unknown).
 * Uses only Vercel's edge geo headers (no third-party lookup per visitor). Nothing is stored.
 */
export async function GET(request: Request) {
  const geo = parseVercelGeoHeaders(request.headers);
  return NextResponse.json(
    { lat: coarse(geo?.lat ?? null), lon: coarse(geo?.lon ?? null) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIp, hashIp } from "@/lib/ip";
import { resolveGeo, type GeoLocation, type GeoSource } from "@/lib/geo";

const THROTTLE_MS = 60 * 60 * 1000; // re-geolocate at most once an hour

export type CaptureResult =
  | { status: "updated"; source: GeoSource; location: Pick<GeoLocation, "city" | "region" | "country"> }
  | { status: "skipped"; reason: "recent" | "unknown" }
  | { status: "error"; message: string };

/**
 * Resolves the request's location (Vercel geo headers → IP lookup fallback) and
 * stores it on the user's profile via the service-role `set_profile_location`
 * RPC. Only a salted hash of the IP is stored. Also claims this IP's anonymous
 * votes for the user (`claim_anonymous_votes`, unthrottled). Never throws.
 */
export async function captureLocation(userId: string, headers: Headers): Promise<CaptureResult> {
  try {
    const admin = createAdminClient();
    const ip = getClientIp(headers);
    let ipHash: string | null = null;
    try {
      ipHash = ip ? hashIp(ip) : null;
    } catch (e) {
      console.error("[location] hashIp:", e instanceof Error ? e.message : e); // e.g. IP_HASH_SALT unset
    }

    // Anonymous votes cast from this IP count toward the upload gate. Runs on
    // every call (not throttled); failures are logged, never fatal.
    if (ipHash) {
      const { error: claimError } = await admin.rpc("claim_anonymous_votes", { p_user: userId, p_ip_hash: ipHash });
      if (claimError) console.error("[location] claim_anonymous_votes:", claimError.message);
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("location_updated_at")
      .eq("id", userId)
      .maybeSingle<{ location_updated_at: string | null }>();
    const last = profile?.location_updated_at ? Date.parse(profile.location_updated_at) : NaN;
    if (Number.isFinite(last) && Date.now() - last < THROTTLE_MS) {
      return { status: "skipped", reason: "recent" };
    }

    const { geo, source } = await resolveGeo(headers, ip, {
      fallbackUrl: process.env.IP_GEO_FALLBACK_URL,
      timeoutMs: 1500,
    });
    // Don't clobber a known location with nulls (e.g. local dev without geo).
    if (!geo || !source) return { status: "skipped", reason: "unknown" };

    const { error } = await admin.rpc("set_profile_location", {
      p_user: userId,
      p_city: geo.city,
      p_region: geo.region,
      p_country: geo.country,
      p_lat: geo.lat,
      p_lon: geo.lon,
      p_ip_hash: ipHash,
    });
    if (error) return { status: "error", message: error.message };

    return { status: "updated", source, location: { city: geo.city, region: geo.region, country: geo.country } };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Location capture failed" };
  }
}

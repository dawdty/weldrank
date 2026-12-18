// IP-based location helpers. Header parsing and response parsing are pure so they
// can be unit tested without a request, network, or Next runtime. IP extraction
// and hashing live in the shared `src/lib/ip.ts` (server-only); callers pass the
// already-extracted IP in, which keeps this module importable from plain tests.

export type GeoLocation = {
  city: string | null;
  region: string | null;
  country: string | null;
  lat: number | null;
  lon: number | null;
};

export type GeoSource = "vercel" | "fallback";

type HeaderLike = Pick<Headers, "get">;

function clean(value: string | null | undefined, max = 120): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function decode(value: string | null): string | null {
  if (value == null) return null;
  try {
    return clean(decodeURIComponent(value.replace(/\+/g, " ")));
  } catch {
    return clean(value);
  }
}

function coord(value: unknown, limit: number): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

function hasAnyField(geo: GeoLocation) {
  return Boolean(geo.city || geo.region || geo.country);
}

/** Strips brackets / ports / IPv4-mapped prefixes from a raw IP token. */
export function normalizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let ip = raw.trim();
  if (!ip || ip.toLowerCase() === "unknown") return null;
  const bracketed = ip.match(/^\[([^\]]+)\](?::\d+)?$/); // [::1]:3000 → ::1
  if (bracketed) ip = bracketed[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) ip = ip.split(":")[0]; // 1.2.3.4:80 → 1.2.3.4
  if (ip.toLowerCase().startsWith("::ffff:") && ip.includes(".")) ip = ip.slice(7);
  return ip;
}

/** True for loopback, private, link-local, CGNAT, multicast, unique-local and unspecified addresses. */
export function isPrivateIp(raw: string): boolean {
  const ip = normalizeIp(raw);
  if (!ip) return true;
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (!v6.includes(":")) return true; // not an IP we understand — treat as non-routable
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
}

/** Reads Vercel's edge geo headers. Returns null when none are present. */
export function parseVercelGeoHeaders(headers: HeaderLike): GeoLocation | null {
  const geo: GeoLocation = {
    city: decode(headers.get("x-vercel-ip-city")),
    region: clean(headers.get("x-vercel-ip-country-region")),
    country: clean(headers.get("x-vercel-ip-country"))?.toUpperCase() ?? null,
    lat: coord(headers.get("x-vercel-ip-latitude"), 90),
    lon: coord(headers.get("x-vercel-ip-longitude"), 180),
  };
  return hasAnyField(geo) ? geo : null;
}

/** Parses an ipapi.co `/{ip}/json/` response body. Returns null on errors / empty bodies. */
export function parseIpapiResponse(body: unknown): GeoLocation | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.error === true || b.reserved === true) return null;
  const str = (v: unknown) => (typeof v === "string" ? clean(v) : null);
  const geo: GeoLocation = {
    city: str(b.city),
    region: str(b.region_code) ?? str(b.region),
    country: (str(b.country_code) ?? str(b.country))?.toUpperCase() ?? null,
    lat: coord(b.latitude, 90),
    lon: coord(b.longitude, 180),
  };
  return hasAnyField(geo) ? geo : null;
}

/**
 * Builds the fallback lookup URL. Supports either a `{ip}` placeholder
 * (`https://ipapi.co/{ip}/json/`) or a base URL (`https://ipapi.co`) to which
 * `/{ip}/json/` is appended.
 */
export function buildFallbackUrl(base: string, ip: string): string {
  const encoded = encodeURIComponent(ip);
  if (base.includes("{ip}")) return base.replaceAll("{ip}", encoded);
  return `${base.replace(/\/+$/, "")}/${encoded}/json/`;
}

export type ResolveGeoOptions = {
  fallbackUrl?: string | null;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export type ResolvedGeo = { geo: GeoLocation | null; source: GeoSource | null };

/**
 * Vercel geo headers first; otherwise a short-timeout lookup against the
 * ipapi-compatible fallback service (skipped for private / loopback IPs).
 */
export async function resolveGeo(
  headers: HeaderLike,
  ip: string | null,
  opts: ResolveGeoOptions = {},
): Promise<ResolvedGeo> {
  const vercel = parseVercelGeoHeaders(headers);
  if (vercel) return { geo: vercel, source: "vercel" };

  const base = opts.fallbackUrl?.trim();
  const target = normalizeIp(ip);
  if (!base || !target || isPrivateIp(target)) return { geo: null, source: null };

  try {
    const res = await (opts.fetchImpl ?? fetch)(buildFallbackUrl(base, target), {
      headers: { accept: "application/json", "user-agent": "welderrank/1.0" },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 1500),
      cache: "no-store",
    });
    if (!res.ok) return { geo: null, source: null };
    const geo = parseIpapiResponse(await res.json());
    return { geo, source: geo ? "fallback" : null };
  } catch {
    return { geo: null, source: null };
  }
}

const regionNames = (() => {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" });
  } catch {
    return null;
  }
})();

/** ISO country code → English name ("US" → "United States"); passes other values through. */
export function countryName(country: string | null | undefined): string | null {
  if (!country) return null;
  if (/^[A-Za-z]{2}$/.test(country) && regionNames) {
    try {
      return regionNames.of(country.toUpperCase()) ?? country;
    } catch {
      return country;
    }
  }
  return country;
}

/** "Austin, TX, United States" — or null when nothing is known. */
export function formatLocation(p: {
  location_city: string | null;
  location_region: string | null;
  location_country: string | null;
}): string | null {
  const parts = [p.location_city, p.location_region, countryName(p.location_country)].filter(
    (v): v is string => Boolean(v),
  );
  const deduped = parts.filter((v, i) => i === 0 || v !== parts[i - 1]); // "Singapore, Singapore"
  return deduped.length ? deduped.join(", ") : null;
}

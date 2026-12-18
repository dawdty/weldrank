import { NextResponse, type NextRequest } from "next/server";
import { getUser } from "@/lib/supabase/server";
import { captureLocation } from "@/app/auth/location";

/**
 * POST /api/profile/location (no body). Stores the signed-in user's approximate
 * location from Vercel geo headers or an IP lookup. Throttled to once an hour.
 */
export async function POST(request: NextRequest) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const result = await captureLocation(user.id, request.headers);
  if (result.status === "error") {
    console.error("[location]", result.message);
    return NextResponse.json({ error: "Could not update location" }, { status: 500 });
  }
  return NextResponse.json(result, { headers: { "cache-control": "no-store" } });
}

"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

export type PresencePoint = { lat: number; lon: number };
type PresenceState = { ready: boolean; count: number; points: PresencePoint[] };

const PresenceContext = createContext<PresenceState>({ ready: false, count: 0, points: [] });
export const usePresence = () => useContext(PresenceContext);

const CHANNEL = "presence:site";
const KEY_STORAGE = "weldrank:presence-key";

/** A random per-browser key: dedupes tabs without exposing who is online. */
function presenceKey() {
  try {
    let key = localStorage.getItem(KEY_STORAGE);
    if (!key) {
      key = crypto.randomUUID();
      localStorage.setItem(KEY_STORAGE, key);
    }
    return key;
  } catch {
    return crypto.randomUUID();
  }
}

const validCoord = (lat: unknown, lon: unknown): lat is number =>
  typeof lat === "number" && typeof lon === "number" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

/**
 * Site-wide live presence over Supabase Realtime (ephemeral; nothing is stored).
 * Each browser tracks one entry carrying its coarse location from /api/presence/geo.
 */
export function PresenceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PresenceState>({ ready: false, count: 0, points: [] });

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase.channel(CHANNEL, { config: { presence: { key: presenceKey() } } });
    let cancelled = false;

    channel.on("presence", { event: "sync" }, () => {
      const all = channel.presenceState<{ lat?: unknown; lon?: unknown }>();
      const points: PresencePoint[] = [];
      for (const metas of Object.values(all)) {
        const m = metas[0];
        if (m && validCoord(m.lat, m.lon)) points.push({ lat: m.lat, lon: m.lon as number });
      }
      setState({ ready: true, count: Object.keys(all).length, points });
    });

    const geo = fetch("/api/presence/geo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { lat: null, lon: null }))
      .catch(() => ({ lat: null, lon: null }));

    channel.subscribe(async (status) => {
      if (status !== "SUBSCRIBED" || cancelled) return;
      const { lat, lon } = await geo;
      if (!cancelled) await channel.track(validCoord(lat, lon) ? { lat, lon } : {});
    });

    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, []);

  return <PresenceContext.Provider value={state}>{children}</PresenceContext.Provider>;
}

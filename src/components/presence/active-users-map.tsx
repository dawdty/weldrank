"use client";

import { geoGraticule10, geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import land110m from "world-atlas/land-110m.json";
import { useEffect, useRef } from "react";
import { Globe2, Move } from "lucide-react";
import { usePresence, type PresencePoint } from "./presence-provider";
import { ONLINE_GREEN, PingDot } from "./ping-dot";

const W = 960;
const H = 470;

// Static geometry: computed once per module load, not per render.
type Topo = Parameters<typeof feature>[0];
const topo = land110m as unknown as Topo;
const land = feature(topo, topo.objects.land as Parameters<typeof feature>[1]);
const projection = geoNaturalEarth1().fitExtent([[8, 8], [W - 8, H - 8]], { type: "Sphere" });
const path = geoPath(projection);
const SPHERE = path({ type: "Sphere" }) ?? "";
const GRATICULE = path(geoGraticule10()) ?? "";
const LAND = path(land) ?? "";

/** Group visitors sharing a (coarse) location into one dot sized by count. */
function cluster(points: PresencePoint[]) {
  const groups = new Map<string, { x: number; y: number; n: number }>();
  for (const p of points) {
    const xy = projection([p.lon, p.lat]);
    if (!xy) continue;
    const k = `${p.lat},${p.lon}`;
    const g = groups.get(k);
    if (g) g.n++;
    else groups.set(k, { x: xy[0], y: xy[1], n: 1 });
  }
  return [...groups.entries()];
}

export function ActiveUsersMap() {
  const { ready, count, points } = usePresence();
  const dots = cluster(points);
  const unplaced = count - points.length;
  const viewport = useRef<HTMLDivElement>(null);
  const centered = useRef(false);

  // Once presence arrives, centre the viewport on where people are (or on the populated north if nobody is placed).
  useEffect(() => {
    const el = viewport.current;
    if (!el || !ready || centered.current) return;
    centered.current = true;
    const svgEl = el.querySelector("svg");
    if (!svgEl) return;
    const scale = svgEl.clientWidth / W;
    const target = dots.length
      ? { x: dots.reduce((a, [, d]) => a + d.x * d.n, 0) / points.length, y: dots.reduce((a, [, d]) => a + d.y * d.n, 0) / points.length }
      : { x: W / 2, y: H * 0.32 };
    el.scrollTo({ left: target.x * scale - el.clientWidth / 2, top: target.y * scale - el.clientHeight / 2 });
  }, [ready, dots, points.length]);

  // Mouse drag-to-pan (touch and trackpads already scroll natively).
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = start.left - (ev.clientX - start.x);
      el.scrollTop = start.top - (ev.clientY - start.y);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  return (
    <section aria-labelledby="online-map-heading" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="online-map-heading" className="flex items-center gap-2 font-heading text-lg font-semibold">
          <Globe2 className="size-4 text-primary" aria-hidden />
          Welders online
          <span className="hidden items-center gap-1 text-xs font-normal text-muted-foreground sm:inline-flex">
            <Move className="size-3" aria-hidden />
            drag to explore
          </span>
        </h2>
        <p className="flex items-center gap-2 text-sm text-muted-foreground tabular-nums">
          <PingDot />
          {ready ? `${count} connected right now` : "Connecting…"}
          {ready && unplaced > 0 && <span className="text-xs">({unplaced} location unknown)</span>}
        </p>
      </div>
      <div
        ref={viewport}
        className="h-[clamp(150px,17vw,190px)] cursor-grab touch-pan-x touch-pan-y overflow-auto overscroll-contain select-none [scrollbar-width:thin] active:cursor-grabbing"
        onPointerDown={onPointerDown}
        tabIndex={0}
        aria-label="World map, scroll or drag to pan"
      >
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="block h-auto w-full min-w-[960px]"
            role="img"
            aria-label={ready ? `World map with ${count} active users, shown at approximate locations` : "World map of active users"}
          >
            <defs>
              <radialGradient id="presence-glow">
                <stop offset="0%" stopColor={ONLINE_GREEN} stopOpacity="0.45" />
                <stop offset="100%" stopColor={ONLINE_GREEN} stopOpacity="0" />
              </radialGradient>
            </defs>
            <path d={SPHERE} fill="color-mix(in oklch, var(--background) 70%, var(--card))" stroke="var(--border)" />
            <path d={GRATICULE} fill="none" stroke="var(--border)" strokeOpacity="0.35" strokeWidth="0.6" />
            <path
              d={LAND}
              fill="color-mix(in oklch, var(--primary) 16%, var(--card))"
              stroke="color-mix(in oklch, var(--primary) 45%, var(--border))"
              strokeWidth="0.6"
            />
            {dots.map(([k, d]) => {
              const r = Math.min(4 + Math.sqrt(d.n) * 1.5, 12);
              return (
                <g key={k} transform={`translate(${d.x} ${d.y})`}>
                  <title>{`${d.n} online near here`}</title>
                  <circle r={r * 3.5} fill="url(#presence-glow)" />
                  <circle
                    r={r}
                    fill={ONLINE_GREEN}
                    className="animate-ping [transform-box:fill-box] [transform-origin:center]"
                    opacity="0.7"
                  />
                  <circle r={r} fill={ONLINE_GREEN} stroke="var(--card)" strokeWidth="1.5" />
                </g>
              );
            })}
          </svg>
      </div>
    </section>
  );
}

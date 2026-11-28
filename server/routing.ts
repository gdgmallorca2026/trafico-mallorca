import net from 'node:net';
import type { Place, RouteAlternative } from '../shared/types';
import { googleEnabled, googleRoutes } from './google';
import { applyTraffic, haversineKm, levelOf, type LocalTime } from './traffic';

// Node 20's happy-eyeballs gives each address only 250 ms, which times out on
// slower networks (fetch fails with ETIMEDOUT while curl works). Be lenient.
net.setDefaultAutoSelectFamilyAttemptTimeout(2000);

const OSRM_URL = process.env.OSRM_URL ?? 'https://router.project-osrm.org';

interface RawRoute {
  coords: [number, number][]; // [lon, lat]
  distanceM: number;
  durationS: number;
  summary: string;
  source: 'osrm' | 'fallback';
}

async function fetchOsrm(points: Place[], alternatives: boolean): Promise<RawRoute[]> {
  const path = points.map((p) => `${p.lon},${p.lat}`).join(';');
  const url = `${OSRM_URL}/route/v1/driving/${path}?alternatives=${alternatives ? 3 : 'false'}&overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
  const json = (await res.json()) as {
    code: string;
    routes: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { summary: string }[] }[];
  };
  if (json.code !== 'Ok' || !json.routes.length) throw new Error(`OSRM ${json.code}`);
  return json.routes.map((r) => ({
    coords: r.geometry.coordinates,
    distanceM: r.distance,
    durationS: r.duration,
    summary: r.legs.map((l) => l.summary).filter(Boolean).join(' → '),
    source: 'osrm',
  }));
}

/**
 * OSRM often returns a single route on the island. Force variety by routing
 * through waypoints offset perpendicular to the straight line (±20% of length).
 */
function detourWaypoints(o: Place, d: Place): Place[] {
  const midLat = (o.lat + d.lat) / 2;
  const midLon = (o.lon + d.lon) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180); // lon degrees shrink with latitude
  const dx = (d.lon - o.lon) * kx;
  const dy = d.lat - o.lat;
  return [0.2, -0.2].map((f) => ({ name: 'via', lat: midLat + dx * f, lon: midLon - (dy * f) / kx }));
}

function isDuplicate(a: RawRoute, list: RawRoute[]): boolean {
  return list.some((b) => Math.abs(a.distanceM - b.distanceM) / b.distanceM < 0.03);
}

async function fetchWithAlternatives(o: Place, d: Place): Promise<RawRoute[]> {
  const routes = await fetchOsrm([o, d], true);
  if (routes.length >= 2) return routes;
  const fastest = routes[0];
  const detours = await Promise.allSettled(detourWaypoints(o, d).map((w) => fetchOsrm([o, w, d], false)));
  for (const r of detours) {
    if (r.status !== 'fulfilled') continue;
    const candidate = r.value[0];
    // Discard absurd detours (> 60% slower in free flow) and near-duplicates.
    if (candidate.durationS > fastest.durationS * 1.6 || isDuplicate(candidate, routes)) continue;
    routes.push(candidate);
  }
  return routes;
}

/** Straight-line estimate so the demo keeps working without network. */
export function fallbackRoute(o: Place, d: Place): RawRoute {
  const km = haversineKm(o.lat, o.lon, d.lat, d.lon) * 1.3; // road detour factor
  const steps = 20;
  const coords: [number, number][] = Array.from({ length: steps + 1 }, (_, i) => [
    o.lon + ((d.lon - o.lon) * i) / steps,
    o.lat + ((d.lat - o.lat) * i) / steps,
  ]);
  return { coords, distanceM: km * 1000, durationS: (km / 60) * 3600, summary: 'Estimación (sin OSRM)', source: 'fallback' };
}

export async function getRawRoutes(o: Place, d: Place): Promise<RawRoute[]> {
  try {
    return await fetchWithAlternatives(o, d);
  } catch (err) {
    console.warn('[routing] OSRM unavailable, using fallback:', (err as Error).message);
    return [fallbackRoute(o, d)];
  }
}

/**
 * Google Routes (real traffic) when a server key is configured; otherwise, or
 * if Google fails, OSRM geometry + the local traffic simulator.
 */
export async function computeAlternatives(o: Place, d: Place, t: LocalTime, departureUtc: Date | null): Promise<RouteAlternative[]> {
  if (googleEnabled()) {
    try {
      return rankRoutes(await googleRoutes(o, d, departureUtc));
    } catch (err) {
      console.warn('[routing] Google Routes failed, using simulator:', (err as Error).message);
    }
  }
  return scoreRoutes(await getRawRoutes(o, d), t);
}

/** Optimal = minimum travel time WITH traffic, not the shortest road. */
function rankRoutes(routes: RouteAlternative[]): RouteAlternative[] {
  routes.sort((a, b) => a.trafficDurationS - b.trafficDurationS);
  routes.forEach((r, i) => {
    r.index = i;
    r.recommended = i === 0;
  });
  return routes;
}

export function scoreRoutes(raw: RawRoute[], t: LocalTime): RouteAlternative[] {
  const scored: RouteAlternative[] = raw.map((r) => {
    const tr = applyTraffic(r.coords, r.durationS, t);
    return {
      index: 0,
      summary: r.summary,
      distanceM: Math.round(r.distanceM),
      baseDurationS: Math.round(r.durationS),
      trafficDurationS: tr.trafficDurationS,
      delayS: Math.max(0, tr.trafficDurationS - Math.round(r.durationS)),
      congestionAvg: Number(tr.congestionAvg.toFixed(3)),
      level: levelOf(tr.congestionAvg),
      worstZone: tr.worstZone,
      recommended: false,
      source: r.source,
      segments: tr.segments,
    };
  });
  return rankRoutes(scored);
}

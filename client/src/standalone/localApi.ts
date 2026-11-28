/**
 * Backend-less implementation of the API for the static (GitHub Pages) build.
 * Routing runs in the browser through the shared core (Google Routes with the
 * browser key, falling back to OSRM + the traffic simulator) and the history
 * lives in this browser's localStorage, seeded with synthetic demo data.
 */
import type { Health, HistoryRow, Place, RouteAlternative, RouteRequest, RouteResponse, Stats } from '../../../shared/types';
import { isInMallorca, PLACES } from '../../../core/places';
import { computeAlternatives } from '../../../core/routing';
import { syntheticRequests, type SyntheticRequest } from '../../../core/synthetic';
import { resolveDeparture } from '../../../core/time';
import { parseLocalTime } from '../../../core/traffic';

const STORAGE_KEY = 'ruta-mallorca:history:v1';
const DEMO_SEED = 80;
const GOOGLE_KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY || undefined;

type Summary = Omit<RouteAlternative, 'segments'>;
interface Stored extends Omit<SyntheticRequest, 'alternatives'> {
  id: number;
  chosenIndex: number;
  alternatives: Summary[]; // geometry is not kept, as in the SQLite version
}

let cache: Stored[] | null = null;

const strip = (alts: RouteAlternative[]): Summary[] => alts.map(({ segments: _s, ...rest }) => rest);

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Private mode or quota: keep working in memory.
  }
}

function all(): Stored[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    cache = null;
  }
  if (!Array.isArray(cache)) {
    cache = syntheticRequests(DEMO_SEED).map((r, i) => ({ ...r, id: i + 1, chosenIndex: 0, alternatives: strip(r.alternatives) }));
    persist();
  }
  return cache;
}

function toRow(s: Stored): HistoryRow {
  const c = s.alternatives[s.chosenIndex];
  return {
    id: s.id,
    createdAt: s.createdAt,
    departureAt: s.departure,
    hour: s.hour,
    originName: s.origin.name,
    originLat: s.origin.lat,
    originLon: s.origin.lon,
    destName: s.destination.name,
    destLat: s.destination.lat,
    destLon: s.destination.lon,
    summary: c.summary,
    alternativesCount: s.alternatives.length,
    chosenIndex: s.chosenIndex,
    distanceM: c.distanceM,
    trafficDurationS: c.trafficDurationS,
    delayS: c.delayS,
    congestionAvg: c.congestionAvg,
    congestionLevel: c.level,
    worstZone: c.worstZone,
  };
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    m.set(k, [...(m.get(k) ?? []), it]);
  }
  return m;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
const r3 = (n: number) => Number(n.toFixed(3));

/** Same aggregates as the SQL in server/db.ts. */
function computeStats(list: Stored[]): Stats {
  const rows = list.map(toRow);
  const weekdayOf = new Map(list.map((s) => [s.id, s.weekday]));
  const n = rows.length;

  const topRoutes = [...groupBy(rows, (r) => `${r.originName}|${r.destName}`).values()]
    .map((g) => ({
      origin: g[0].originName,
      dest: g[0].destName,
      count: g.length,
      avgDurationMin: r1(avg(g.map((r) => r.trafficDurationS)) / 60),
      avgDelayMin: r1(avg(g.map((r) => r.delayS)) / 60),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const byHour = [...groupBy(rows, (r) => String(r.hour)).values()]
    .map((g) => ({
      hour: g[0].hour,
      count: g.length,
      avgCongestion: r3(avg(g.map((r) => r.congestionAvg))),
      avgDelayMin: r1(avg(g.map((r) => r.delayS)) / 60),
    }))
    .sort((a, b) => a.hour - b.hour);

  const heatmap = [...groupBy(rows, (r) => `${weekdayOf.get(r.id)}-${r.hour}`).values()].map((g) => ({
    weekday: weekdayOf.get(g[0].id)!,
    hour: g[0].hour,
    count: g.length,
    avgCongestion: avg(g.map((r) => r.congestionAvg)),
  }));

  const zones = [...groupBy(rows.filter((r) => r.worstZone), (r) => r.worstZone!).entries()]
    .map(([zone, g]) => ({ zone, count: g.length }))
    .sort((a, b) => b.count - a.count);

  const levels = [...groupBy(rows, (r) => r.congestionLevel).values()].map((g) => ({ level: g[0].congestionLevel, count: g.length }));

  const endpoints = rows.flatMap((r) => [
    { name: r.originName, lat: r.originLat, lon: r.originLon },
    { name: r.destName, lat: r.destLat, lon: r.destLon },
  ]);
  const places = [...groupBy(endpoints, (p) => p.name).values()]
    .map((g) => ({ name: g[0].name, lat: avg(g.map((p) => p.lat)), lon: avg(g.map((p) => p.lon)), count: g.length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 30);

  return {
    totals: {
      requests: n,
      avgDurationMin: r1(avg(rows.map((r) => r.trafficDurationS)) / 60),
      avgDelayMin: r1(avg(rows.map((r) => r.delayS)) / 60),
      avgCongestion: r3(avg(rows.map((r) => r.congestionAvg))),
      followRecommendationPct: n ? r1((100 * rows.filter((r) => r.chosenIndex === 0).length) / n) : 0,
    },
    topRoutes,
    byHour,
    heatmap,
    zones,
    levels,
    places,
  };
}

export const localApi = {
  health: async (): Promise<Health> => ({ ok: true, traffic: GOOGLE_KEY ? 'google' : 'simulated' }),

  places: async (): Promise<Place[]> => PLACES,

  route: async (body: RouteRequest): Promise<RouteResponse> => {
    if (!isInMallorca(body.origin) || !isInMallorca(body.destination)) throw new Error('Origen y destino deben estar en Mallorca');
    const departure = resolveDeparture(body.departure);
    const t = parseLocalTime(departure.localIso)!;
    const alternatives = await computeAlternatives(body.origin, body.destination, t, departure.utc, GOOGLE_KEY);
    const rows = all();
    const id = (rows[rows.length - 1]?.id ?? 0) + 1;
    rows.push({
      id,
      createdAt: new Date().toISOString(),
      departure: t.iso,
      hour: t.hour,
      weekday: t.weekday,
      origin: body.origin,
      destination: body.destination,
      chosenIndex: 0,
      alternatives: strip(alternatives),
    });
    persist();
    return { requestId: id, departure: t.iso, alternatives };
  },

  choose: async (id: number, chosenIndex: number): Promise<{ ok: true }> => {
    const row = all().find((r) => r.id === id);
    if (!row || !row.alternatives[chosenIndex]) throw new Error('Petición o alternativa no encontrada');
    row.chosenIndex = chosenIndex;
    persist();
    return { ok: true };
  },

  history: async (q = '', limit = 50): Promise<{ rows: HistoryRow[]; total: number }> => {
    const needle = q.trim().toLowerCase();
    const matches = all()
      .filter((s) => !needle || s.origin.name.toLowerCase().includes(needle) || s.destination.name.toLowerCase().includes(needle))
      .slice()
      .reverse();
    return { rows: matches.slice(0, limit).map(toRow), total: matches.length };
  },

  stats: async (days = 30): Promise<Stats> => {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    return computeStats(all().filter((s) => s.createdAt >= since));
  },
};

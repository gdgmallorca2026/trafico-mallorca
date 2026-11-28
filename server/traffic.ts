import type { CongestionLevel, RouteSegment } from '../shared/types';

/**
 * Traffic simulator. Mallorca has no open real-time traffic feed, so we model
 * known hotspots with time-of-day / weekday / season profiles. Swap
 * `pointCongestion` for a real provider (TomTom, HERE, DGT) without touching
 * the rest of the pipeline.
 */

type Profile = 'commuter' | 'tourist' | 'airport';

interface Zone {
  id: string;
  name: string;
  lat: number;
  lon: number;
  radiusKm: number;
  profile: Profile;
  maxPenalty: number; // factor = 1 + congestion * maxPenalty
}

export const ZONES: Zone[] = [
  { id: 'palma', name: 'Palma centro', lat: 39.572, lon: 2.65, radiusKm: 3, profile: 'commuter', maxPenalty: 1.4 },
  { id: 'ma20-w', name: 'Vía de Cintura (oeste)', lat: 39.585, lon: 2.62, radiusKm: 1.8, profile: 'commuter', maxPenalty: 1.3 },
  { id: 'ma20-n', name: 'Vía de Cintura (norte)', lat: 39.597, lon: 2.665, radiusKm: 1.8, profile: 'commuter', maxPenalty: 1.3 },
  { id: 'ma20-e', name: 'Vía de Cintura (este)', lat: 39.583, lon: 2.705, radiusKm: 1.8, profile: 'commuter', maxPenalty: 1.2 },
  { id: 'ma19', name: 'Ma-19 Aeropuerto', lat: 39.545, lon: 2.73, radiusKm: 3, profile: 'airport', maxPenalty: 1.0 },
  { id: 'ma13', name: 'Ma-13 Palma–Inca', lat: 39.655, lon: 2.78, radiusKm: 4, profile: 'commuter', maxPenalty: 0.9 },
  { id: 'ma1', name: 'Ma-1 Calvià', lat: 39.53, lon: 2.53, radiusKm: 4, profile: 'tourist', maxPenalty: 1.0 },
  { id: 'soller', name: 'Sóller', lat: 39.766, lon: 2.715, radiusKm: 2, profile: 'tourist', maxPenalty: 1.2 },
  { id: 'alcudia', name: 'Alcúdia–Pollença', lat: 39.86, lon: 3.1, radiusKm: 4, profile: 'tourist', maxPenalty: 0.9 },
  { id: 'manacor', name: 'Manacor', lat: 39.57, lon: 3.21, radiusKm: 2, profile: 'commuter', maxPenalty: 0.7 },
];

const BACKGROUND_CONGESTION = 0.05;

export interface LocalTime {
  iso: string; // "YYYY-MM-DDTHH:mm"
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
  month: number; // 1..12
}

/** Parses a local Mallorca time string without depending on the server TZ. */
export function parseLocalTime(s: string): LocalTime | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || h > 23 || mi > 59) return null;
  const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return { iso: s.slice(0, 16), hour: h, minute: mi, weekday, month: mo };
}

const gauss = (x: number, mu: number, sigma: number) => Math.exp(-((x - mu) ** 2) / (2 * sigma ** 2));

// Deterministic noise per zone and 15-minute bucket: repeatable within a demo.
function noise(zoneId: string, t: LocalTime): number {
  const key = `${zoneId}|${t.iso.slice(0, 13)}|${Math.floor(t.minute / 15)}`;
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) / 0xffffffff - 0.5) * 0.2; // ±0.1
}

export function zoneCongestion(zone: Zone, t: LocalTime): number {
  const h = t.hour + t.minute / 60;
  const weekend = t.weekday === 0 || t.weekday === 6;
  const summer = t.month >= 6 && t.month <= 9;
  let c: number;
  switch (zone.profile) {
    case 'commuter':
      c = Math.max(0.9 * gauss(h, 8.25, 0.8), 0.6 * gauss(h, 14, 0.7), 0.85 * gauss(h, 18.5, 1));
      if (weekend) c *= 0.45;
      break;
    case 'tourist':
      c = 0.75 * gauss(h, 13, 3) * (weekend ? 1.15 : 1) * (summer ? 1.3 : 0.6);
      break;
    case 'airport':
      c = Math.max(0.6 * gauss(h, 7, 1.2), 0.7 * gauss(h, 13, 2), 0.65 * gauss(h, 20.5, 1.5)) * (summer ? 1.3 : 0.8);
      break;
  }
  return clamp01(c + noise(zone.id, t));
}

function clamp01(x: number) {
  return Math.min(1, Math.max(0, x));
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

interface PointTraffic {
  congestion: number;
  factor: number;
  zone: Zone | null;
}

function pointCongestion(lat: number, lon: number, t: LocalTime): PointTraffic {
  let best: PointTraffic = { congestion: BACKGROUND_CONGESTION, factor: 1 + BACKGROUND_CONGESTION * 0.5, zone: null };
  for (const z of ZONES) {
    const d = haversineKm(lat, lon, z.lat, z.lon);
    if (d > z.radiusKm) continue;
    const c = zoneCongestion(z, t) * (1 - (d / z.radiusKm) * 0.5); // softer at the edge
    const factor = 1 + c * z.maxPenalty;
    if (factor > best.factor) best = { congestion: c, factor, zone: z };
  }
  return best;
}

export function levelOf(c: number): CongestionLevel {
  if (c < 0.2) return 'fluido';
  if (c < 0.4) return 'moderado';
  return 'denso';
}

export interface RouteTraffic {
  trafficDurationS: number;
  congestionAvg: number;
  worstZone: string | null;
  segments: RouteSegment[];
}

/**
 * Distributes the free-flow duration along the geometry by distance and
 * multiplies each segment by its traffic factor.
 * @param coords GeoJSON order: [lon, lat]
 */
export function applyTraffic(coords: [number, number][], baseDurationS: number, t: LocalTime): RouteTraffic {
  const segs: { len: number; pt: PointTraffic; a: [number, number]; b: [number, number] }[] = [];
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const [lon1, lat1] = coords[i - 1];
    const [lon2, lat2] = coords[i];
    const len = haversineKm(lat1, lon1, lat2, lon2);
    if (len === 0) continue;
    segs.push({ len, pt: pointCongestion((lat1 + lat2) / 2, (lon1 + lon2) / 2, t), a: [lat1, lon1], b: [lat2, lon2] });
    total += len;
  }
  if (total === 0) return { trafficDurationS: baseDurationS, congestionAvg: 0, worstZone: null, segments: [] };

  let duration = 0;
  let congestionSum = 0;
  const zoneDelay = new Map<string, number>();
  const segments: RouteSegment[] = [];

  for (const s of segs) {
    const base = (baseDurationS * s.len) / total;
    duration += base * s.pt.factor;
    congestionSum += s.pt.congestion * s.len;
    if (s.pt.zone) zoneDelay.set(s.pt.zone.name, (zoneDelay.get(s.pt.zone.name) ?? 0) + base * (s.pt.factor - 1));

    const level = levelOf(s.pt.congestion);
    const last = segments[segments.length - 1];
    if (last && last.level === level) {
      last.coords.push(s.b);
      last.km += s.len;
    } else segments.push({ level, km: s.len, coords: [s.a, s.b] });
  }

  let worstZone: string | null = null;
  let worst = 0;
  for (const [name, d] of zoneDelay) if (d > worst) [worst, worstZone] = [d, name];

  return { trafficDurationS: Math.round(duration), congestionAvg: congestionSum / total, worstZone, segments };
}

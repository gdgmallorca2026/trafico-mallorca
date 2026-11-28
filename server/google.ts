import type { CongestionLevel, Place, RouteAlternative, RouteSegment } from '../shared/types';
import { haversineKm, levelOf } from './traffic';

/**
 * Real-time routing with the Google Routes API (computeRoutes).
 * TRAFFIC_AWARE_OPTIMAL + TRAFFIC_ON_POLYLINE gives the duration with live
 * (or predictive, for future departures) traffic, the free-flow duration and
 * the speed category of every stretch of the polyline.
 */

const ENDPOINT = 'https://routes.googleapis.com/directions/v2:computeRoutes';
const FIELD_MASK = [
  'routes.duration',
  'routes.staticDuration',
  'routes.distanceMeters',
  'routes.description',
  'routes.polyline.encodedPolyline',
  'routes.travelAdvisory.speedReadingIntervals',
].join(',');

const SPEED_LEVEL: Record<string, CongestionLevel> = { NORMAL: 'fluido', SLOW: 'moderado', TRAFFIC_JAM: 'denso' };
const SPEED_WEIGHT: Record<CongestionLevel, number> = { fluido: 0, moderado: 0.5, denso: 1 };

interface GoogleRoute {
  duration?: string; // "1234s"
  staticDuration?: string;
  distanceMeters?: number;
  description?: string;
  polyline?: { encodedPolyline?: string };
  travelAdvisory?: {
    speedReadingIntervals?: { startPolylinePointIndex?: number; endPolylinePointIndex?: number; speed?: string }[];
  };
}

export function googleEnabled(): boolean {
  return !!process.env.GOOGLE_SERVER_KEY;
}

const seconds = (s?: string) => (s ? Math.round(parseFloat(s)) : 0);

/** Google's encoded polyline algorithm → [lat, lon][]. */
export function decodePolyline(encoded: string): [number, number][] {
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lon = 0;
  while (index < encoded.length) {
    for (const axis of [0, 1]) {
      let result = 0;
      let shift = 0;
      let b: number;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (axis === 0) lat += delta;
      else lon += delta;
    }
    points.push([lat / 1e5, lon / 1e5]);
  }
  return points;
}

function buildSegments(points: [number, number][], intervals: NonNullable<GoogleRoute['travelAdvisory']>['speedReadingIntervals']) {
  // Level of each stretch between point i and i+1; Google omits zero/default fields.
  const levels: CongestionLevel[] = Array(Math.max(0, points.length - 1)).fill('fluido');
  for (const iv of intervals ?? []) {
    const level = SPEED_LEVEL[iv.speed ?? 'NORMAL'] ?? 'fluido';
    for (let i = iv.startPolylinePointIndex ?? 0; i < (iv.endPolylinePointIndex ?? 0) && i < levels.length; i++) levels[i] = level;
  }

  const segments: RouteSegment[] = [];
  let weighted = 0;
  let totalKm = 0;
  levels.forEach((level, i) => {
    const [a, b] = [points[i], points[i + 1]];
    const km = haversineKm(a[0], a[1], b[0], b[1]);
    weighted += SPEED_WEIGHT[level] * km;
    totalKm += km;
    const last = segments[segments.length - 1];
    if (last && last.level === level) {
      last.coords.push(b);
      last.km += km;
    } else segments.push({ level, km, coords: [a, b] });
  });
  return { segments, speedCongestion: totalKm ? weighted / totalKm : 0 };
}

export async function googleRoutes(o: Place, d: Place, departureUtc: Date | null): Promise<RouteAlternative[]> {
  const body = {
    origin: { location: { latLng: { latitude: o.lat, longitude: o.lon } } },
    destination: { location: { latLng: { latitude: d.lat, longitude: d.lon } } },
    travelMode: 'DRIVE',
    routingPreference: 'TRAFFIC_AWARE_OPTIMAL',
    computeAlternativeRoutes: true,
    extraComputations: ['TRAFFIC_ON_POLYLINE'],
    languageCode: 'es-ES',
    units: 'METRIC',
    ...(departureUtc ? { departureTime: departureUtc.toISOString() } : {}),
  };

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': process.env.GOOGLE_SERVER_KEY!,
      'X-Goog-FieldMask': FIELD_MASK,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  const json = (await res.json()) as { routes?: GoogleRoute[]; error?: { status: string; message: string } };
  if (!res.ok || json.error) throw new Error(`Routes API ${json.error?.status ?? res.status}: ${json.error?.message ?? ''}`);
  if (!json.routes?.length) throw new Error('Routes API: no routes');

  return json.routes.map((r) => {
    const points = decodePolyline(r.polyline?.encodedPolyline ?? '');
    const traffic = seconds(r.duration);
    const base = seconds(r.staticDuration) || traffic;
    const { segments, speedCongestion } = buildSegments(points, r.travelAdvisory?.speedReadingIntervals);
    // Congestion blends the overall delay ratio (+30% ≈ 0.4, "denso") with the share of slow stretches.
    const ratioCongestion = Math.min(1, Math.max(0, (traffic / base - 1) / 0.75));
    const congestion = Math.max(ratioCongestion, speedCongestion);
    return {
      index: 0,
      summary: r.description ?? '',
      distanceM: r.distanceMeters ?? 0,
      baseDurationS: base,
      trafficDurationS: traffic,
      delayS: Math.max(0, traffic - base),
      congestionAvg: Number(congestion.toFixed(3)),
      level: levelOf(congestion),
      worstZone: null,
      recommended: false,
      source: 'google',
      segments,
    };
  });
}

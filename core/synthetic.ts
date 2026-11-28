// Synthetic history for demos: commuter-peak hours and a few popular pairs.
// Uses the offline straight-line router, so it makes no network calls.
import type { Place, RouteAlternative } from '../shared/types';
import { PLACES } from './places';
import { fallbackRoute, scoreRoutes } from './routing';
import { parseLocalTime } from './traffic';

export interface SyntheticRequest {
  createdAt: string;
  departure: string;
  hour: number;
  weekday: number;
  origin: Place;
  destination: Place;
  alternatives: RouteAlternative[];
}

const HOUR_WEIGHTS = [1, 0.5, 0.3, 0.2, 0.3, 1, 3, 7, 9, 6, 4, 4, 5, 6, 6, 5, 5, 7, 8, 6, 4, 3, 2, 1.5];
const HOT_PAIRS: [string, string][] = [
  ['Palma', 'Aeropuerto PMI'],
  ['Inca', 'Palma'],
  ['Palma', 'Sóller'],
  ['Marratxí', 'Palma'],
  ['Aeropuerto PMI', 'Alcúdia'],
  ['Palma', 'Magaluf'],
  ['Manacor', 'Palma'],
];

function pickWeighted(weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) < 0) return i;
  return weights.length - 1;
}

const pad = (n: number) => String(n).padStart(2, '0');
const byName = new Map(PLACES.map((p) => [p.name, p]));
const randomPlace = () => PLACES[Math.floor(Math.random() * PLACES.length)];

/** `n` requests spread over the last `days` days, oldest first. */
export function syntheticRequests(n: number, days = 30): SyntheticRequest[] {
  const out: SyntheticRequest[] = [];
  while (out.length < n) {
    const date = new Date(Date.now() - Math.floor(Math.random() * days) * 86_400_000);
    const hour = pickWeighted(HOUR_WEIGHTS);
    const minute = Math.floor(Math.random() * 60);
    const t = parseLocalTime(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(hour)}:${pad(minute)}`)!;

    let [o, d] =
      Math.random() < 0.6 ? HOT_PAIRS[Math.floor(Math.random() * HOT_PAIRS.length)].map((x) => byName.get(x)!) : [randomPlace(), randomPlace()];
    if (o === d) continue;
    if (Math.random() < 0.5) [o, d] = [d, o];

    const createdAt = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute)).toISOString();
    out.push({ createdAt, departure: t.iso, hour: t.hour, weekday: t.weekday, origin: o, destination: d, alternatives: scoreRoutes([fallbackRoute(o, d)], t) });
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

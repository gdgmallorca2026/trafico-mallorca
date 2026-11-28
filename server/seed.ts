/**
 * Fills the history with synthetic requests so the analytics module has data
 * for the demo. Uses the offline fallback router (no OSRM calls).
 * Usage: npm run seed -- 800
 */
import './env';
import { saveRequest } from './db';
import { PLACES } from './places';
import { fallbackRoute, scoreRoutes } from './routing';
import { parseLocalTime } from './traffic';

const N = Number(process.argv[2]) || 600;

// Weighted hours: more requests at commuter peaks.
const HOUR_WEIGHTS = [1, 0.5, 0.3, 0.2, 0.3, 1, 3, 7, 9, 6, 4, 4, 5, 6, 6, 5, 5, 7, 8, 6, 4, 3, 2, 1.5];
// A few popular pairs to make "top routes" meaningful.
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

const byName = new Map(PLACES.map((p) => [p.name, p]));
const pad = (n: number) => String(n).padStart(2, '0');

for (let i = 0; i < N; i++) {
  const daysAgo = Math.floor(Math.random() * 30);
  const date = new Date(Date.now() - daysAgo * 86400_000);
  const hour = pickWeighted(HOUR_WEIGHTS);
  const minute = Math.floor(Math.random() * 60);
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(hour)}:${pad(minute)}`;
  const t = parseLocalTime(local)!;

  let [o, d] = Math.random() < 0.6
    ? HOT_PAIRS[Math.floor(Math.random() * HOT_PAIRS.length)].map((n) => byName.get(n)!)
    : [PLACES[Math.floor(Math.random() * PLACES.length)], PLACES[Math.floor(Math.random() * PLACES.length)]];
  if (o === d) continue;
  if (Math.random() < 0.5) [o, d] = [d, o];

  const alternatives = scoreRoutes([fallbackRoute(o, d)], t);
  const createdAt = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute)).toISOString();
  saveRequest({ createdAt, departure: t.iso, hour: t.hour, weekday: t.weekday, origin: o, destination: d, alternatives });
}

console.log(`Seed completado: ~${N} peticiones sintéticas.`);

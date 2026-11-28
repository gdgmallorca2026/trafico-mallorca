/**
 * Fills the history with synthetic requests so the analytics module has data
 * for the demo. Uses the offline fallback router (no Google/OSRM calls).
 * Usage: npm run seed -- 800
 */
import './env';
import { syntheticRequests } from '../core/synthetic';
import { saveRequest } from './db';

const N = Number(process.argv[2]) || 600;
for (const r of syntheticRequests(N)) saveRequest(r);
console.log(`Seed completado: ${N} peticiones sintéticas.`);

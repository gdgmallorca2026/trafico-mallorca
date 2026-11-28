import './env';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { Health, Place, RouteRequest, RouteResponse } from '../shared/types';
import { getStats, listHistory, saveRequest, setChosen } from './db';
import { isInMallorca, PLACES } from '../core/places';
import { computeAlternatives } from '../core/routing';
import { resolveDeparture } from '../core/time';
import { parseLocalTime } from '../core/traffic';

const GOOGLE_KEY = process.env.GOOGLE_SERVER_KEY || undefined;
const app = express();
app.use(express.json({ limit: '100kb' }));

function isPlace(p: unknown): p is Place {
  const x = p as Place;
  return !!x && typeof x.name === 'string' && Number.isFinite(x.lat) && Number.isFinite(x.lon);
}

app.get('/api/health', (_req, res) => res.json({ ok: true, traffic: GOOGLE_KEY ? 'google' : 'simulated' } satisfies Health));
app.get('/api/places', (_req, res) => res.json(PLACES));

app.post('/api/route', async (req, res) => {
  const body = req.body as RouteRequest;
  if (!isPlace(body.origin) || !isPlace(body.destination)) {
    return res.status(400).json({ error: 'origin y destination son obligatorios ({name, lat, lon})' });
  }
  if (!isInMallorca(body.origin) || !isInMallorca(body.destination)) {
    return res.status(400).json({ error: 'Origen y destino deben estar en Mallorca' });
  }
  if (body.departure !== undefined && !parseLocalTime(body.departure)) {
    return res.status(400).json({ error: 'departure debe tener formato YYYY-MM-DDTHH:mm' });
  }

  const departure = resolveDeparture(body.departure);
  const t = parseLocalTime(departure.localIso)!;
  const alternatives = await computeAlternatives(body.origin, body.destination, t, departure.utc, GOOGLE_KEY);
  const requestId = saveRequest({
    departure: t.iso,
    hour: t.hour,
    weekday: t.weekday,
    origin: body.origin,
    destination: body.destination,
    alternatives,
  });
  res.json({ requestId, departure: t.iso, alternatives } satisfies RouteResponse);
});

app.patch('/api/history/:id', (req, res) => {
  const id = Number(req.params.id);
  const chosenIndex = Number(req.body?.chosenIndex);
  if (!Number.isInteger(id) || !Number.isInteger(chosenIndex)) return res.status(400).json({ error: 'Parámetros inválidos' });
  if (!setChosen(id, chosenIndex)) return res.status(404).json({ error: 'Petición o alternativa no encontrada' });
  res.json({ ok: true });
});

app.get('/api/history', (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const offset = Math.max(0, Number(req.query.offset) || 0);
  const q = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : undefined;
  res.json(listHistory({ limit, offset, q }));
});

app.get('/api/stats', (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  res.json(getStats(days));
});

// In production the same process serves the built SPA.
const clientDir = path.resolve('dist/client');
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
}

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => console.log(`API lista en http://localhost:${PORT} · tráfico: ${GOOGLE_KEY ? 'Google Routes' : 'simulado'}`));

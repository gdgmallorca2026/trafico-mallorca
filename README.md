# Ruta Mallorca

![Ruta Mallorca: planificador de rutas con tráfico en escritorio y móvil](docs/cover.png)

Calcula la ruta óptima entre dos puntos de Mallorca según el **tráfico en tiempo real** (Google Routes API) y guarda cada consulta para analizarla después.

| Versión | URL | Qué incluye |
|---|---|---|
| **Producción** | **https://rutamallorca.nicorueda.dev** | App completa con backend: tráfico real de Google e historial compartido en SQLite |
| Demo estática | https://gdgmallorca2026.github.io/trafico-mallorca/ | Sin backend: ruta calculada en el navegador e historial guardado en cada navegador |

## Arranque rápido

```bash
npm install
cp .env.example .env  # y rellena las claves de Google (ver abajo)
npm run seed -- 600   # opcional: 600 peticiones sintéticas para la demo de analítica
npm run dev           # web en http://localhost:5173 · API en http://localhost:3001
```

Sin claves la app sigue funcionando: usa OSRM + el simulador de tráfico y la cabecera muestra **"Tráfico simulado"**.

### Claves de Google Maps Platform

| Variable | Clave | APIs | Restricción |
|---|---|---|---|
| `GOOGLE_SERVER_KEY` | servidor | Routes API, Places API (New) | Solo backend; nunca llega al navegador |
| `VITE_GOOGLE_MAPS_KEY` | navegador | Maps JavaScript API, Places API (New) | Referentes HTTP: `http://localhost:5173/*` + el dominio de producción |
| `VITE_GOOGLE_MAP_ID` | opcional | — | Map ID propio; por defecto `DEMO_MAP_ID` |

`.env` está en `.gitignore`. Para producción añade a la clave de navegador `http://localhost:3001/*` (si pruebas `npm start` en local) y tu dominio.

### Producción (un solo proceso sirve la API y la SPA)

```bash
npm run build && npm start            # http://localhost:3001
# o con Docker (la clave de navegador se incrusta al compilar; la de servidor va en runtime)
docker build --build-arg VITE_GOOGLE_MAPS_KEY=... -t ruta-mallorca .
docker run -p 3001:3001 -e GOOGLE_SERVER_KEY=... -v ruta-data:/data ruta-mallorca
```

Otras variables: `PORT` (3001), `DB_PATH` (`data/app.db`), `OSRM_URL`.

### Demo en GitHub Pages (sin backend)

**https://gdgmallorca2026.github.io/trafico-mallorca/** se publica automáticamente con cada push a `main` (`.github/workflows/pages.yml`).

Es una compilación estática (`VITE_STANDALONE=true`): la ruta se calcula en el navegador con el mismo código de `core/` y el historial se guarda en el `localStorage` de cada visitante, con 80 consultas de ejemplo al entrar por primera vez. Para que use tráfico real, la clave de navegador necesita:

- **Restricción de API**: añadir **Routes API** a Maps JavaScript API y Places API (New).
- **Referentes HTTP**: añadir `https://gdgmallorca2026.github.io/*`.
- Estar guardada como secreto `VITE_GOOGLE_MAPS_KEY` del repositorio.

Sin eso, la demo funciona igual con OSRM y el simulador, y lo indica con "Tráfico simulado".

```bash
VITE_STANDALONE=true VITE_BASE=/trafico-mallorca/ npm run build   # probar la versión de Pages en local
```

Despliegue recomendado: **Railway / Fly.io / Render** con el `Dockerfile` y un **volumen montado en `/data`** (SQLite necesita disco persistente; Vercel/Netlify serverless no sirven para esto).

## 1. Arquitectura

```
React + Vite (SPA)  ──/api──►  Express (Node 20, TS vía tsx)
  Google Maps JS (vis.gl)         ├─ google.ts   → Google Routes API (tráfico real + alternativas)
  tema claro/oscuro (sistema)     ├─ routing.ts  → elige proveedor; respaldo OSRM + traffic.ts (simulador)
                                  ├─ time.ts     → hora local de Mallorca ↔ UTC
                                  └─ db.ts       → SQLite (better-sqlite3, WAL)
```

| Capa | Elección | Por qué |
|---|---|---|
| Frontend | React 18 + TS + Vite | Arranque instantáneo, HMR |
| Mapa | Google Maps JavaScript API vía `@vis.gl/react-google-maps` | Las condiciones de Google exigen mostrar sus rutas sobre su mapa; modo oscuro nativo |
| UI | CSS propio con tokens (diseño "Escritorio" claro + "Medianoche" oscuro), fuente Figtree | Sin librería de componentes ni de gráficas |
| Backend | Express + tsx | Cero build del servidor; tipos compartidos (`shared/types.ts`) |
| Rutas y tráfico | Google Routes API `computeRoutes` | Tráfico real, alternativas y velocidad por tramo |
| Respaldo | OSRM público + simulador propio | La demo no se cae si Google falla o no hay claves |
| BD | SQLite | Un fichero, cero infraestructura, SQL para analítica |

## 2. Ruta óptima según tráfico

1. **Origen/destino**: 24 puntos de interés (`server/places.ts`) o clic en el mapa. Se validan contra el bounding box de la isla.
2. **Hora de salida** (selector en tramos de 30 min): si cae en el tramo actual se usa **tráfico en directo**; si es futura, el **tráfico previsto** de Google; si ya pasó hoy, la misma hora **mañana** (Google no acepta salidas en el pasado). La UI lo indica ("salida mañana 08:30").
3. **Petición** a Routes API con `routingPreference: TRAFFIC_AWARE_OPTIMAL`, `computeAlternativeRoutes: true` y `extraComputations: [TRAFFIC_ON_POLYLINE]`. Se piden solo los campos necesarios (`X-Goog-FieldMask`) para no pagar SKUs superiores.
4. **Por alternativa**: `duration` (con tráfico), `staticDuration` (sin tráfico), retraso, distancia, carreteras (`description`) y `speedReadingIntervals` → tramos `NORMAL/SLOW/TRAFFIC_JAM` = fluido/moderado/denso, que colorean la ruta en el mapa y la barra de la tarjeta.
5. **Nivel de la ruta**: el máximo entre el retraso relativo (+30 % ≈ denso) y la proporción de tramos lentos.
6. **Óptima** = menor tiempo **con tráfico**.

Respaldo (`traffic.ts`): 10 zonas calientes (Vía de Cintura, Ma-13, Ma-19, Sóller, Alcúdia…) con perfiles por hora, día y temporada sobre la geometría de OSRM.

## 3. Historial y análisis

Tabla `route_requests`: hora de petición y de salida (con `hour`/`weekday` desnormalizados para agrupar), origen y destino con coordenadas, número de alternativas, **alternativa elegida** (se actualiza con `PATCH` cuando el usuario escoge otra), métricas de la ruta elegida, nivel, proveedor (`google`/`osrm`/`fallback`) y un resumen JSON de todas las alternativas (sin geometría).

En la UI:
- **Historial**: filtros Todas / Hoy / Tráfico denso; tocar una consulta la recalcula.
- **Análisis**: peticiones, duración media, retraso medio, peticiones por hora de salida coloreadas por tráfico, top de rutas, reparto fluido/moderado/denso y mapa de lugares más consultados.

`GET /api/stats` también devuelve el mapa de calor día × hora, puntos críticos y % de usuarios que siguen la recomendación.

## 4. Plan por fases

| Fase | Entregable |
|---|---|
| 0 | Esqueleto, mapa, lista de lugares ✅ |
| 1 | Ruta óptima con tráfico (Google Routes + respaldo simulado) ✅ |
| 2 | Persistencia + historial ✅ |
| 3 | Análisis + seed de datos ✅ |
| 4 | Diseño claro/oscuro, escritorio y móvil ✅ |
| 5 | Autocompletado de direcciones (Places API New), "mejor hora para salir" |
| 6 | Desplegar, ensayar la demo |

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | `{ ok, traffic: 'google' \| 'simulated' }` |
| GET | `/api/places` | Puntos de interés |
| POST | `/api/route` | `{origin, destination, departure?}` → alternativas ordenadas y salida efectiva |
| PATCH | `/api/history/:id` | `{chosenIndex}` registra la alternativa elegida |
| GET | `/api/history?q=&limit=&offset=` | Historial |
| GET | `/api/stats?days=` | Agregados para el análisis |

## Notas

- Node 20: se sube `net.setDefaultAutoSelectFamilyAttemptTimeout` a 2 s porque con el valor por defecto (250 ms) `fetch` fallaba con `ETIMEDOUT` en redes lentas.
- `npm run seed` genera datos sintéticos con el simulador (no consume cuota de Google).

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import type { HistoryRow, Place, RouteAlternative, Stats } from '../shared/types';

const DB_PATH = process.env.DB_PATH ?? path.resolve('data/app.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS route_requests (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at         TEXT    NOT NULL,
  departure_at       TEXT    NOT NULL,
  hour               INTEGER NOT NULL,
  weekday            INTEGER NOT NULL,
  origin_name        TEXT    NOT NULL,
  origin_lat         REAL    NOT NULL,
  origin_lon         REAL    NOT NULL,
  dest_name          TEXT    NOT NULL,
  dest_lat           REAL    NOT NULL,
  dest_lon           REAL    NOT NULL,
  alternatives_count INTEGER NOT NULL,
  chosen_index       INTEGER NOT NULL DEFAULT 0,
  distance_m         INTEGER NOT NULL,
  base_duration_s    INTEGER NOT NULL,
  traffic_duration_s INTEGER NOT NULL,
  delay_s            INTEGER NOT NULL,
  congestion_avg     REAL    NOT NULL,
  congestion_level   TEXT    NOT NULL,
  worst_zone         TEXT,
  alternatives_json  TEXT    NOT NULL,
  source             TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rr_created ON route_requests(created_at);
CREATE INDEX IF NOT EXISTS idx_rr_pair    ON route_requests(origin_name, dest_name);
CREATE INDEX IF NOT EXISTS idx_rr_time    ON route_requests(weekday, hour);
`);

export interface SaveInput {
  createdAt?: string;
  departure: string;
  hour: number;
  weekday: number;
  origin: Place;
  destination: Place;
  alternatives: RouteAlternative[];
}

const insertStmt = db.prepare(`
INSERT INTO route_requests (created_at, departure_at, hour, weekday, origin_name, origin_lat, origin_lon,
  dest_name, dest_lat, dest_lon, alternatives_count, chosen_index, distance_m, base_duration_s,
  traffic_duration_s, delay_s, congestion_avg, congestion_level, worst_zone, alternatives_json, source)
VALUES (@createdAt, @departure, @hour, @weekday, @oName, @oLat, @oLon, @dName, @dLat, @dLon, @count, @chosen,
  @distance, @base, @traffic, @delay, @congestion, @level, @worstZone, @altsJson, @source)`);

/** Stores the request with the recommended route as the default chosen one. */
export function saveRequest(input: SaveInput, chosenIndex = 0): number {
  const chosen = input.alternatives[chosenIndex];
  // Geometry is not persisted: summaries are enough for analytics and keep the DB small.
  const altsJson = JSON.stringify(
    input.alternatives.map(({ segments: _s, ...rest }) => rest),
  );
  const info = insertStmt.run({
    createdAt: input.createdAt ?? new Date().toISOString(),
    departure: input.departure,
    hour: input.hour,
    weekday: input.weekday,
    oName: input.origin.name,
    oLat: input.origin.lat,
    oLon: input.origin.lon,
    dName: input.destination.name,
    dLat: input.destination.lat,
    dLon: input.destination.lon,
    count: input.alternatives.length,
    chosen: chosenIndex,
    distance: chosen.distanceM,
    base: chosen.baseDurationS,
    traffic: chosen.trafficDurationS,
    delay: chosen.delayS,
    congestion: chosen.congestionAvg,
    level: chosen.level,
    worstZone: chosen.worstZone,
    altsJson,
    source: chosen.source,
  });
  return Number(info.lastInsertRowid);
}

/** Records which alternative the user actually picked, refreshing the chosen-route columns. */
export function setChosen(id: number, chosenIndex: number): boolean {
  const row = db.prepare('SELECT alternatives_json FROM route_requests WHERE id = ?').get(id) as
    | { alternatives_json: string }
    | undefined;
  if (!row) return false;
  const alts = JSON.parse(row.alternatives_json) as Omit<RouteAlternative, 'segments'>[];
  const alt = alts[chosenIndex];
  if (!alt) return false;
  db.prepare(
    `UPDATE route_requests SET chosen_index=?, distance_m=?, base_duration_s=?, traffic_duration_s=?,
     delay_s=?, congestion_avg=?, congestion_level=?, worst_zone=? WHERE id=?`,
  ).run(chosenIndex, alt.distanceM, alt.baseDurationS, alt.trafficDurationS, alt.delayS, alt.congestionAvg, alt.level, alt.worstZone, id);
  return true;
}

export function listHistory(opts: { limit: number; offset: number; q?: string }): { rows: HistoryRow[]; total: number } {
  const where = opts.q ? 'WHERE origin_name LIKE @q OR dest_name LIKE @q' : '';
  const params = { q: `%${opts.q ?? ''}%`, limit: opts.limit, offset: opts.offset };
  const rows = db
    .prepare(
      `SELECT id, created_at createdAt, departure_at departureAt, hour,
        origin_name originName, origin_lat originLat, origin_lon originLon,
        dest_name destName, dest_lat destLat, dest_lon destLon,
        COALESCE(json_extract(alternatives_json, '$[' || chosen_index || '].summary'), '') summary,
        alternatives_count alternativesCount, chosen_index chosenIndex, distance_m distanceM,
        traffic_duration_s trafficDurationS, delay_s delayS, congestion_avg congestionAvg,
        congestion_level congestionLevel, worst_zone worstZone
       FROM route_requests ${where} ORDER BY id DESC LIMIT @limit OFFSET @offset`,
    )
    .all(params) as HistoryRow[];
  const { total } = db.prepare(`SELECT COUNT(*) total FROM route_requests ${where}`).get(params) as { total: number };
  return { rows, total };
}

export function getStats(days: number): Stats {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const p = { since };
  const r1 = (n: number) => Math.round(n * 10) / 10;

  const t = db
    .prepare(
      `SELECT COUNT(*) requests, COALESCE(AVG(traffic_duration_s),0)/60.0 avgDurationMin,
        COALESCE(AVG(delay_s),0)/60.0 avgDelayMin, COALESCE(AVG(congestion_avg),0) avgCongestion,
        COALESCE(100.0 * SUM(chosen_index = 0) / COUNT(*), 0) followRecommendationPct
       FROM route_requests WHERE created_at >= @since`,
    )
    .get(p) as Stats['totals'];

  const topRoutes = db
    .prepare(
      `SELECT origin_name origin, dest_name dest, COUNT(*) count,
        AVG(traffic_duration_s)/60.0 avgDurationMin, AVG(delay_s)/60.0 avgDelayMin
       FROM route_requests WHERE created_at >= @since
       GROUP BY origin_name, dest_name ORDER BY count DESC LIMIT 10`,
    )
    .all(p) as Stats['topRoutes'];

  const byHour = db
    .prepare(
      `SELECT hour, COUNT(*) count, AVG(congestion_avg) avgCongestion, AVG(delay_s)/60.0 avgDelayMin
       FROM route_requests WHERE created_at >= @since GROUP BY hour ORDER BY hour`,
    )
    .all(p) as Stats['byHour'];

  const heatmap = db
    .prepare(
      `SELECT weekday, hour, COUNT(*) count, AVG(congestion_avg) avgCongestion
       FROM route_requests WHERE created_at >= @since GROUP BY weekday, hour`,
    )
    .all(p) as Stats['heatmap'];

  const zones = db
    .prepare(
      `SELECT worst_zone zone, COUNT(*) count FROM route_requests
       WHERE created_at >= @since AND worst_zone IS NOT NULL GROUP BY worst_zone ORDER BY count DESC`,
    )
    .all(p) as Stats['zones'];

  const levels = db
    .prepare(
      `SELECT congestion_level level, COUNT(*) count FROM route_requests
       WHERE created_at >= @since GROUP BY congestion_level`,
    )
    .all(p) as Stats['levels'];

  // Each request counts once for its origin and once for its destination.
  const places = db
    .prepare(
      `SELECT name, AVG(lat) lat, AVG(lon) lon, COUNT(*) count FROM (
         SELECT origin_name name, origin_lat lat, origin_lon lon FROM route_requests WHERE created_at >= @since
         UNION ALL
         SELECT dest_name, dest_lat, dest_lon FROM route_requests WHERE created_at >= @since
       ) GROUP BY name ORDER BY count DESC LIMIT 30`,
    )
    .all(p) as Stats['places'];

  return {
    totals: {
      requests: t.requests,
      avgDurationMin: r1(t.avgDurationMin),
      avgDelayMin: r1(t.avgDelayMin),
      avgCongestion: Number(t.avgCongestion.toFixed(3)),
      followRecommendationPct: r1(t.followRecommendationPct),
    },
    topRoutes: topRoutes.map((r) => ({ ...r, avgDurationMin: r1(r.avgDurationMin), avgDelayMin: r1(r.avgDelayMin) })),
    byHour: byHour.map((r) => ({ ...r, avgCongestion: Number(r.avgCongestion.toFixed(3)), avgDelayMin: r1(r.avgDelayMin) })),
    heatmap,
    zones,
    levels,
    places,
  };
}

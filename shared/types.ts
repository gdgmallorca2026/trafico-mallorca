// Contract shared by client and server.

export interface Place {
  name: string;
  lat: number;
  lon: number;
}

export type CongestionLevel = 'fluido' | 'moderado' | 'denso';

export interface RouteSegment {
  level: CongestionLevel;
  km: number;
  coords: [number, number][]; // [lat, lon] ready for Leaflet
}

export interface RouteAlternative {
  index: number;
  summary: string;
  distanceM: number;
  baseDurationS: number;
  trafficDurationS: number;
  delayS: number;
  congestionAvg: number; // 0..1
  level: CongestionLevel;
  worstZone: string | null;
  recommended: boolean;
  source: 'google' | 'osrm' | 'fallback';
  segments: RouteSegment[];
}

export interface RouteRequest {
  origin: Place;
  destination: Place;
  departure?: string; // local Mallorca time "YYYY-MM-DDTHH:mm"
}

export interface Health {
  ok: boolean;
  traffic: 'google' | 'simulated';
}

export interface RouteResponse {
  requestId: number;
  departure: string;
  alternatives: RouteAlternative[];
}

export interface HistoryRow {
  id: number;
  createdAt: string;
  departureAt: string;
  hour: number;
  originName: string;
  originLat: number;
  originLon: number;
  destName: string;
  destLat: number;
  destLon: number;
  summary: string;
  alternativesCount: number;
  chosenIndex: number;
  distanceM: number;
  trafficDurationS: number;
  delayS: number;
  congestionAvg: number;
  congestionLevel: CongestionLevel;
  worstZone: string | null;
}

export interface Stats {
  totals: {
    requests: number;
    avgDurationMin: number;
    avgDelayMin: number;
    avgCongestion: number;
    followRecommendationPct: number;
  };
  topRoutes: { origin: string; dest: string; count: number; avgDurationMin: number; avgDelayMin: number }[];
  byHour: { hour: number; count: number; avgCongestion: number; avgDelayMin: number }[];
  heatmap: { weekday: number; hour: number; count: number; avgCongestion: number }[];
  zones: { zone: string; count: number }[];
  levels: { level: CongestionLevel; count: number }[];
  places: { name: string; lat: number; lon: number; count: number }[];
}

import type { Health, HistoryRow, Place, RouteRequest, RouteResponse, Stats } from '../../shared/types';
import { localApi } from './standalone/localApi';

async function http<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json' }, ...init });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

const httpApi = {
  health: () => http<Health>('/api/health'),
  places: () => http<Place[]>('/api/places'),
  route: (body: RouteRequest) => http<RouteResponse>('/api/route', { method: 'POST', body: JSON.stringify(body) }),
  choose: (id: number, chosenIndex: number) =>
    http<{ ok: true }>(`/api/history/${id}`, { method: 'PATCH', body: JSON.stringify({ chosenIndex }) }),
  history: (q = '', limit = 50) =>
    http<{ rows: HistoryRow[]; total: number }>(`/api/history?limit=${limit}&q=${encodeURIComponent(q)}`),
  stats: (days = 30) => http<Stats>(`/api/stats?days=${days}`),
};

export type Api = typeof httpApi;

// VITE_STANDALONE=true (GitHub Pages build): no backend, everything runs in the browser.
export const api: Api = import.meta.env.VITE_STANDALONE === 'true' ? localApi : httpApi;

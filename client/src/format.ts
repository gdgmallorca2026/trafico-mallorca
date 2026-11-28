import type { CongestionLevel } from '../../shared/types';

export const LEVEL_LABEL: Record<CongestionLevel, string> = { fluido: 'Fluido', moderado: 'Moderado', denso: 'Denso' };

const pad = (n: number) => String(n).padStart(2, '0');

/** 8.5 → "08:30" */
export function fmtHour(h: number): string {
  const hh = Math.floor(h);
  return `${pad(hh)}:${pad(Math.round((h - hh) * 60))}`;
}

export const toMinutes = (s: number) => Math.round(s / 60);

/** Same thresholds as the server's levelOf(). */
export function levelOf(c: number): CongestionLevel {
  if (c < 0.2) return 'fluido';
  if (c < 0.4) return 'moderado';
  return 'denso';
}

export function currentHalfHourIdx(): number {
  const d = new Date();
  return d.getHours() * 2 + (d.getMinutes() >= 30 ? 1 : 0);
}

/** Local "YYYY-MM-DDTHH:mm" for today at the given hour. */
export function todayAt(h: number): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${fmtHour(h)}`;
}

/** "Hoy 08:30", "Ayer 18:00", "Lun 09:15" */
export function fmtWhen(iso: string): string {
  const d = new Date(iso);
  const t0 = new Date();
  t0.setHours(0, 0, 0, 0);
  const d0 = new Date(d);
  d0.setHours(0, 0, 0, 0);
  const diff = Math.round((t0.getTime() - d0.getTime()) / 864e5);
  const day = diff === 0 ? 'Hoy' : diff === 1 ? 'Ayer' : ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][d.getDay()];
  return `${day} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function isToday(iso: string): boolean {
  return new Date(iso).toDateString() === new Date().toDateString();
}

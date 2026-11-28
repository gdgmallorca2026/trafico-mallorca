// Mallorca local time helpers, independent of the server's own timezone.

const fmt = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Instant → local Mallorca "YYYY-MM-DDTHH:mm". */
export function madridIso(date = new Date()): string {
  return fmt.format(date).replace(' ', 'T');
}

/** Local Mallorca "YYYY-MM-DDTHH:mm" → instant. */
export function madridToUtc(iso: string): Date {
  const asUtc = Date.parse(`${iso}:00Z`);
  const offset = Date.parse(`${madridIso(new Date(asUtc))}:00Z`) - asUtc; // Madrid is ahead of UTC
  return new Date(asUtc - offset);
}

export interface Departure {
  localIso: string; // effective local departure, stored in history
  utc: Date | null; // null = leave now (live traffic)
}

/**
 * The Routes API rejects past departure times. A time in the current
 * half-hour slot means "now" (live traffic); an earlier time means the same
 * time tomorrow (Google's predictive traffic).
 */
export function resolveDeparture(iso: string | undefined): Departure {
  if (!iso) return { localIso: madridIso(), utc: null };
  const now = Date.now();
  let utc = madridToUtc(iso.slice(0, 16));
  if (utc.getTime() <= now + 60_000) {
    if (now - utc.getTime() < 30 * 60_000) return { localIso: madridIso(), utc: null };
    utc = new Date(utc.getTime() + 86_400_000);
  }
  return { localIso: madridIso(utc), utc };
}

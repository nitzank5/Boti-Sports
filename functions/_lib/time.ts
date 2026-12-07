// Asia/Jerusalem helpers. Israeli sources give naive local times ("2026-12-07T20:00:00").
export const TZ = 'Asia/Jerusalem';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function wallClock(d: Date) {
  const p: Record<string, number> = {};
  for (const { type, value } of partsFmt.formatToParts(d)) if (type !== 'literal') p[type] = Number(value);
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset of Jerusalem from UTC at the given instant, in minutes (+120 / +180). */
export function offsetMinutes(d: Date): number {
  const w = wallClock(d);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** "YYYY-MM-DD" in Jerusalem. */
export function jerusalemDate(d: Date = new Date()): string {
  const w = wallClock(d);
  return `${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/** Naive Jerusalem wall-clock ("2026-12-07T20:00:00" or "2026-12-07 20:00") -> ISO UTC. */
export function jerusalemLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x ?? 0));
  const guess = Date.UTC(y, mo - 1, d, h, mi, s || 0);
  let utc = guess - offsetMinutes(new Date(guess)) * 60000;
  // Re-check once around DST transitions.
  utc = guess - offsetMinutes(new Date(utc)) * 60000;
  return new Date(utc).toISOString();
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" -> "DD-MM-YYYY" (ONE tv-schedule format). */
export function toDmy(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return `${d}-${m}-${y}`;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

const TZ = 'Asia/Jerusalem';

const timeFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const weekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'long' });

/** "20:45" in Jerusalem time */
export const fmtTime = (iso: string) => timeFmt.format(new Date(iso));

/** "YYYY-MM-DD" in Jerusalem */
export const jerusalemYmd = (d: Date = new Date()) => dateFmt.format(d);

/** "היום" / "מחר" / "יום שלישי 8.12" */
export function fmtDay(ymd: string): string {
  const today = jerusalemYmd();
  const tomorrow = jerusalemYmd(new Date(Date.now() + 86400000));
  const [y, m, d] = ymd.split('-').map(Number);
  const label = `${weekdayFmt.format(new Date(Date.UTC(y, m - 1, d)))} ${d}.${m}`;
  if (ymd === today) return `היום · ${label}`;
  if (ymd === tomorrow) return `מחר · ${label}`;
  return label;
}

/** "עכשיו" / "לפני 5 דק'" / "לפני 2 שע'" / "לפני 3 ימים" */
export function fmtAgo(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60000);
  if (min < 1) return 'עכשיו';
  if (min < 60) return `לפני ${min} דק'`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? 'לפני שעה' : `לפני ${h} שע'`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
}

const shortDayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' });
/** "שבת 12.12" / "ד׳ 16.12" (compact, for match lists) */
export const fmtShortDate = (iso: string) =>
  shortDayFmt.formatToParts(new Date(iso)).filter((p) => p.type !== 'literal' || p.value === '.').map((p) =>
    p.type === 'weekday' ? `${p.value.replace(/^יום /, '')} ` : p.value).join('');

/** ymd + n days (calendar arithmetic, no time zone involved). */
export function addYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const shortWeekdayFmt = new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'short' });
/** Date strip label: "אתמול" / "היום" / "מחר" / ["ה׳", "17.12"] */
export function dayChip(ymd: string, today: string): { top: string; bottom: string } {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = `${d}.${m}`;
  const rel: Record<string, string> = { [addYmd(today, -1)]: 'אתמול', [today]: 'היום', [addYmd(today, 1)]: 'מחר' };
  const wd = shortWeekdayFmt.format(new Date(Date.UTC(y, m - 1, d))).replace(/^יום /, '');
  return { top: rel[ymd] ?? wd, bottom: date };
}

/** "בעוד 45 דק'" / "בעוד 3 שע'" — only within a day; null otherwise. */
export function fmtCountdown(iso: string, now = Date.now()): string | null {
  const min = Math.round((Date.parse(iso) - now) / 60000);
  if (min <= 0 || min >= 24 * 60) return null;
  if (min < 60) return `בעוד ${min} דק'`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return h === 1 && rest < 10 ? 'בעוד שעה' : rest >= 30 && h < 6 ? `בעוד ${h}.5 שע'` : `בעוד ${h} שע'`;
}

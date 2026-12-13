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

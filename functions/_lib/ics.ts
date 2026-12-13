// Minimal iCalendar (RFC 5545) writer for the match calendar.
import type { TeamMatch } from '../../shared/types';
import { MAX_CALENDAR_TEAMS, TEAMS } from '../../shared/teams';
const KNOWN = new Set(TEAMS.map((t) => t.id));

/** "22,3,x,22" -> [3, 22]: known teams only, sorted, unique, at most MAX_CALENDAR_TEAMS. */
export function parseTeamIds(param: string | null): number[] {
  const ids = (param ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && KNOWN.has(n));
  return [...new Set(ids)].sort((a, b) => a - b).slice(0, MAX_CALENDAR_TEAMS);
}

const MATCH_MS = 2 * 3600_000; // kickoff to final whistle, roughly

/** Escape text values (backslash, semicolon, comma, newline). */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Lines longer than 75 octets are folded (continuation lines start with a space). */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let len = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (len + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      len = 0;
    }
    cur += ch;
    len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function matchSummary(m: TeamMatch): string {
  const score = m.home.score != null && m.away.score != null ? ` ${m.home.score}-${m.away.score}` : '';
  return `⚽ ${m.home.name} – ${m.away.name}${score}`;
}

export function buildIcs(matches: TeamMatch[], opts: { name: string; siteUrl: string; now?: number }): string {
  const now = stamp(opts.now ?? Date.now());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//boti-sports//match calendar//HE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(opts.name)}`,
    'X-WR-TIMEZONE:Asia/Jerusalem',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H',
  ];
  for (const m of matches) {
    const start = Date.parse(m.kickoff);
    lines.push(
      'BEGIN:VEVENT',
      `UID:one-match-${m.id}@boti-sports`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(start + MATCH_MS)}`,
      `SUMMARY:${esc(matchSummary(m))}`,
      `DESCRIPTION:${esc(`${m.competition}\n${opts.siteUrl}`)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

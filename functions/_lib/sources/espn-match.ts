// SOURCE: ESPN public site API — full bench and team statistics of a Premier League match.
//   https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard?dates=YYYYMMDD
//   https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event={id}
// No key. Names are in English. ONE stays the source for score, minute, events and starters;
// this only adds what ONE lacks: players who stayed on the bench, statistics, and past meetings.
import type { MatchStats, PastMeeting, StatKey } from '../../../shared/types';
import { fetchJson } from '../http';

/** ONE team id → ESPN team id (Premier League; add promoted teams each summer). */
export const ESPN_TEAM: Record<number, string> = {
  5838: '349', 49: '359', 62: '362', 5853: '337', 4864: '331', 51: '363', 53: '388', 4720: '384', 55: '368',
  4658: '370', 5248: '306', 63: '373', 57: '357', 64: '364', 65: '382', 56: '360', 61: '361', 4717: '393',
  52: '366', 68: '367',
};

interface RawCompetitor { homeAway: 'home' | 'away'; team: { id: string } }
interface RawScoreboard { events?: { id: string; date: string; competitions: { competitors: RawCompetitor[] }[] }[] }
interface RawRosterPlayer { starter?: boolean; subbedIn?: boolean; jersey?: string; athlete?: { id?: string; displayName?: string } }
interface RawSummary {
  boxscore?: { teams?: { homeAway?: string; statistics?: { name: string; displayValue: string }[] }[] };
  rosters?: { homeAway?: string; roster?: RawRosterPlayer[] }[];
  seasonseries?: {
    type?: string;
    events?: { date?: string; competitionName?: string; statusType?: { completed?: boolean }; competitors?: { homeAway?: string; score?: string; team?: { id?: string } }[] }[];
  }[];
}

export interface BenchPlayer { id: string; name: string; number: number | null }
export interface EspnMatch { bench: { home: BenchPlayer[]; away: BenchPlayer[] }; stats: MatchStats | null }

/** The ESPN event of a match: same teams, else the only event kicking off at the same time. */
export function findEvent(sb: RawScoreboard, kickoff: string, homeId: number, awayId: number): string | null {
  const events = sb.events ?? [];
  const h = ESPN_TEAM[homeId];
  const a = ESPN_TEAM[awayId];
  const side = (e: (typeof events)[number], s: 'home' | 'away') => e.competitions[0]?.competitors.find((c) => c.homeAway === s)?.team.id;
  const byTeams = events.find((e) => side(e, 'home') === h && side(e, 'away') === a);
  if (h && a) return byTeams?.id ?? null;
  const t = Date.parse(kickoff);
  const sameTime = events.filter((e) => Math.abs(Date.parse(e.date) - t) < 5 * 60_000);
  return sameTime.length === 1 ? sameTime[0].id : null;
}

const STAT: Record<string, StatKey> = {
  possessionPct: 'possession', totalShots: 'shots', shotsOnTarget: 'onTarget',
  wonCorners: 'corners', foulsCommitted: 'fouls', offsides: 'offsides',
};

export function parseSummary(raw: RawSummary): EspnMatch {
  if (!raw || (!raw.rosters && !raw.boxscore)) throw new Error('unexpected ESPN JSON (format changed?)');
  const bench = { home: [] as BenchPlayer[], away: [] as BenchPlayer[] };
  for (const r of raw.rosters ?? []) {
    if (r.homeAway !== 'home' && r.homeAway !== 'away') continue;
    bench[r.homeAway] = (r.roster ?? [])
      .filter((p) => !p.starter && !p.subbedIn && p.athlete?.displayName) // who came on is already in ONE's events
      .map((p) => ({ id: p.athlete!.id ?? p.athlete!.displayName!, name: p.athlete!.displayName!, number: p.jersey ? Number(p.jersey) : null }));
  }
  let stats: MatchStats | null = null;
  for (const t of raw.boxscore?.teams ?? []) {
    if (t.homeAway !== 'home' && t.homeAway !== 'away') continue;
    for (const s of t.statistics ?? []) {
      const key = STAT[s.name];
      const v = Number(s.displayValue);
      if (!key || !Number.isFinite(v)) continue;
      stats ??= {};
      (stats[key] ??= { home: 0, away: 0 })[t.homeAway] = v;
    }
  }
  return { bench, stats };
}

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1';
export const fetchEspnEventId = async (kickoff: string, homeId: number, awayId: number) =>
  findEvent(await fetchJson<RawScoreboard>(`${BASE}/scoreboard?dates=${kickoff.slice(0, 10).replace(/-/g, '')}`, { timeoutMs: 4000 }), kickoff, homeId, awayId);
/** Their last meetings (ESPN's "head-to-head" series, up to 5), with ONE team ids. */
export function parseMeetings(raw: RawSummary): PastMeeting[] {
  const one = new Map(Object.entries(ESPN_TEAM).map(([oneId, espnId]) => [espnId, Number(oneId)]));
  const series = raw.seasonseries?.find((x) => x.type === 'head-to-head');
  const out: PastMeeting[] = [];
  for (const e of series?.events ?? []) {
    if (e.statusType?.completed === false) continue;
    const side = (s: 'home' | 'away') => e.competitors?.find((c) => c.homeAway === s);
    const h = side('home');
    const a = side('away');
    const homeId = one.get(h?.team?.id ?? '');
    const awayId = one.get(a?.team?.id ?? '');
    const hs = Number(h?.score);
    const as = Number(a?.score);
    if (!homeId || !awayId || !e.date || h?.score == null || a?.score == null || !Number.isFinite(hs) || !Number.isFinite(as)) continue;
    out.push({ date: e.date.slice(0, 10), homeId, awayId, homeScore: hs, awayScore: as, competition: competitionName(e.competitionName) });
  }
  return out.sort((x, y) => y.date.localeCompare(x.date));
}

/** "2024-25 English Premier League" → "פרמייר ליג"; unknown names stay in English. */
function competitionName(s: string | undefined): string | null {
  if (!s) return null;
  if (/Premier League/.test(s)) return 'פרמייר ליג';
  if (/FA Cup/.test(s)) return 'הגביע האנגלי';
  if (/League Cup|Carabao/.test(s)) return 'גביע הליגה';
  if (/Championship/.test(s)) return "צ'מפיונשיפ";
  if (/Champions League/.test(s)) return 'ליגת האלופות';
  return s.replace(/^\d{4}(-\d{2})?\s+/, '');
}

export const fetchEspnMeetings = async (eventId: string) =>
  parseMeetings(await fetchJson<RawSummary>(`${BASE}/summary?event=${eventId}`, { timeoutMs: 4000 }));
export const fetchEspnMatch = async (eventId: string) =>
  parseSummary(await fetchJson<RawSummary>(`${BASE}/summary?event=${eventId}`, { timeoutMs: 4000 }));

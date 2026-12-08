// SOURCE: ONE match API — live state, events and lineups of one match.
//   https://www.one.co.il/api/matches/{id}
// Live state: ONE's league feed is cached on their CDN for up to ~7 minutes
// (s-maxage=120 + stale-while-revalidate=300) and was seen going back from 2-1 to 1-0;
// this endpoint is cached for 10 seconds, so in-play matches are corrected from it.
// Same status/minute rules as one-league.ts. Team ids are NOT in this response.
import type { LineupPlayer, Match, MatchEvent, MatchEventType, PlayerPosition } from '../../../shared/types';
import { fetchJson } from '../http';

interface RawSide { score?: number | null }
interface RawPlayer { id: number; name: string; number?: number | null; position?: string }
interface RawEvent { minute: number; addMinute?: number; type: string; team: string; player?: string; playerIn?: string }
interface RawMatch {
  id: number; isLive: boolean; isStarted: boolean; minute: number; addMinute: number; statusText?: string;
  homeTeam: RawSide; awayTeam: RawSide;
  homeLineup?: RawPlayer[]; awayLineup?: RawPlayer[]; events?: RawEvent[];
}

export type LiveState = Pick<Match, 'status' | 'minute'> & { homeScore: number | null; awayScore: number | null };
export interface OneMatch { live: LiveState; lineups: { home: LineupPlayer[]; away: LineupPlayer[] }; events: MatchEvent[] }

const score = (s?: number | null) => (typeof s === 'number' && s >= 0 ? s : null);
const fmtMinute = (m: number, add = 0) => (add > 0 ? `${m}+${add}'` : `${m}'`);

export function parseOneMatchLive(raw: RawMatch): LiveState {
  if (typeof raw?.isLive !== 'boolean' || !raw.homeTeam || !raw.awayTeam) throw new Error('unexpected match JSON (format changed?)');
  const homeScore = score(raw.homeTeam.score);
  const awayScore = score(raw.awayTeam.score);
  const status: Match['status'] = raw.isLive ? 'live' : raw.isStarted || (homeScore !== null && awayScore !== null) ? 'post' : 'pre';
  let minute: string | null = null;
  if (status === 'live') {
    if (raw.statusText?.includes('מחצית')) minute = 'מחצית';
    else if (raw.minute > 0) minute = fmtMinute(raw.minute, raw.addMinute);
  }
  return { status, minute, homeScore, awayScore };
}

const POSITIONS: PlayerPosition[] = ['GK', 'DEF', 'MID', 'ATT'];
const lineup = (ps?: RawPlayer[]): LineupPlayer[] =>
  (ps ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    number: p.number ?? null,
    position: POSITIONS.includes(p.position as PlayerPosition) ? (p.position as PlayerPosition) : 'OTHER',
  }));

function eventType(t: string): MatchEventType {
  const s = t.toLowerCase();
  if (s.includes('own')) return 'own_goal';
  if (s.includes('pen') && s.includes('miss')) return 'other';
  if (s.includes('pen')) return 'penalty';
  if (s.includes('goal')) return 'goal';
  if (s.includes('red') || s.includes('second_yellow')) return 'red';
  if (s.includes('yellow')) return 'yellow';
  if (s.includes('sub')) return 'sub';
  return 'other';
}

export function parseOneMatch(raw: RawMatch): OneMatch {
  const live = parseOneMatchLive(raw);
  const events: MatchEvent[] = (raw.events ?? [])
    .filter((e) => e.team === 'home' || e.team === 'away')
    .map((e) => ({
      minute: fmtMinute(e.minute, e.addMinute),
      type: eventType(e.type),
      team: e.team as 'home' | 'away',
      player: e.player ?? '',
      playerIn: e.playerIn || null,
    }));
  return { live, lineups: { home: lineup(raw.homeLineup), away: lineup(raw.awayLineup) }, events };
}

const get = (id: number) => fetchJson<RawMatch>(`https://www.one.co.il/api/matches/${id}`, { timeoutMs: 4000 });
export const fetchOneMatchLive = async (id: number) => parseOneMatchLive(await get(id));
export const fetchOneMatch = async (id: number) => parseOneMatch(await get(id));

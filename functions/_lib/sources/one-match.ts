// SOURCE: ONE match API — the live state of one match.
//   https://www.one.co.il/api/matches/{id}
// Used to correct live matches: ONE's league feed is cached on their CDN for up to
// ~7 minutes (s-maxage=120 + stale-while-revalidate=300) and was seen going back from
// 2-1 to 1-0; this endpoint is cached for 10 seconds.
// Same status/minute rules as one-league.ts.
import type { Match } from '../../../shared/types';
import { fetchJson } from '../http';

interface RawSide { score?: number | null }
interface RawMatch {
  id: number; isLive: boolean; isStarted: boolean; minute: number; addMinute: number;
  homeTeam: RawSide; awayTeam: RawSide;
}

export type LiveState = Pick<Match, 'status' | 'minute'> & { homeScore: number | null; awayScore: number | null };

const score = (s?: number | null) => (typeof s === 'number' && s >= 0 ? s : null);

export function parseOneMatchLive(raw: RawMatch): LiveState {
  if (typeof raw?.isLive !== 'boolean' || !raw.homeTeam || !raw.awayTeam) throw new Error('unexpected match JSON (format changed?)');
  const homeScore = score(raw.homeTeam.score);
  const awayScore = score(raw.awayTeam.score);
  const status: Match['status'] = raw.isLive ? 'live' : raw.isStarted || (homeScore !== null && awayScore !== null) ? 'post' : 'pre';
  let minute: string | null = null;
  if (status === 'live' && raw.minute > 0) minute = raw.addMinute > 0 ? `${raw.minute}+${raw.addMinute}'` : `${raw.minute}'`;
  return { status, minute, homeScore, awayScore };
}

export async function fetchOneMatchLive(id: number): Promise<LiveState> {
  return parseOneMatchLive(await fetchJson<RawMatch>(`https://www.one.co.il/api/matches/${id}`, { timeoutMs: 4000 }));
}

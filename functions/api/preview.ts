// GET /api/preview?id=481379 — before a match: each team's form and their past meetings.
// Meetings: Opta via ONE (Ligat Ha'Al, published close to the match), ESPN (Premier League);
// other competitions show form only.
import type { Match, MatchPreviewResponse, PastMeeting, SourceStatus } from '../../shared/types';
import { COMP_KEYS } from '../../shared/types';
import { form } from '../../shared/form';
import { cachedResponse, fromSource } from '../_lib/cache';
import { loadLeague } from '../_lib/feeds';
import { fetchOneTeam } from '../_lib/sources/one-team';
import { fetchOptaMeetings } from '../_lib/sources/opta-preview';
import { fetchEspnEventId, fetchEspnMeetings } from '../_lib/sources/espn-match';

const SHOWN = 5;

export const onRequestGet: PagesFunction = async (ctx) => {
  const id = Number(new URL(ctx.request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: 'bad id' }, { status: 400 });
  const leagues = await Promise.all(COMP_KEYS.map((l) => loadLeague(ctx, l)));
  let found: Omit<Match, 'channels'> | undefined;
  for (const r of leagues) found ??= r.data?.matches.find((m) => m.id === id);
  if (!found) return Response.json({ error: 'unknown match' }, { status: 404 });
  const m = found;

  // An hour: Opta publishes a preview only close to the match (on match day it is there).
  return cachedResponse(ctx, ctx.request, 3600, async (): Promise<MatchPreviewResponse> => {
    const team = (teamId: number) =>
      fromSource(ctx, `one-team:${teamId}`, 'ONE · קבוצה', () => fetchOneTeam(teamId), { softTimeoutMs: 4000, freshEnoughMs: () => 6 * 3600_000 });
    const meetings = async () => {
      if (m.league === 'isr') return fromSource(ctx, `opta-meetings:${id}`, 'ONE · מפגשים', () => fetchOptaMeetings(id), { softTimeoutMs: 6000, freshEnoughMs: () => Infinity });
      if (m.league === 'epl') {
        return fromSource(ctx, `espn-meetings:${id}`, 'ESPN · מפגשים', async () => {
          const ev = await fetchEspnEventId(m.kickoff, m.home.id, m.away.id);
          return ev ? fetchEspnMeetings(ev) : [];
        }, { softTimeoutMs: 5000, freshEnoughMs: () => Infinity });
      }
      return null;
    };
    const [home, away, met] = await Promise.all([team(m.home.id), team(m.away.id), meetings()]);
    const list: PastMeeting[] = met?.data ?? [];
    return {
      form: { home: form(home.data?.recent ?? [], m.home.id), away: form(away.data?.recent ?? [], m.away.id) },
      meetings: list.slice(0, SHOWN),
      record: recordOf(list, m.home.id),
      updatedAt: new Date().toISOString(),
      sources: [home.status, away.status, met?.status].filter((s): s is SourceStatus => !!s),
    };
  });
};

/** Wins of this match's home team, draws and wins of the other team, over the meetings given. */
export function recordOf(list: PastMeeting[], homeId: number): MatchPreviewResponse['record'] {
  if (list.length === 0) return null;
  const r = { homeWins: 0, draws: 0, awayWins: 0, of: list.length };
  for (const x of list) {
    const mine = x.homeId === homeId ? x.homeScore : x.awayScore;
    const theirs = x.homeId === homeId ? x.awayScore : x.homeScore;
    if (mine > theirs) r.homeWins++;
    else if (mine < theirs) r.awayWins++;
    else r.draws++;
  }
  return r;
}

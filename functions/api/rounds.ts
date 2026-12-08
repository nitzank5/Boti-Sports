// GET /api/rounds?league=isr|epl|ucl[&round=מחזור 14]
// Matches of one round (default: the current one). Data comes from the same ONE feed as the table.
import type { RoundsResponse } from '../../shared/types';
import { isLeagueKey } from '../../shared/types';
import { currentRound, roundOrder } from '../../shared/rounds';
import { cachedResponse } from '../_lib/cache';
import { loadLeague, withFreshLive } from '../_lib/feeds';

export const onRequestGet: PagesFunction = (ctx) => {
  const params = new URL(ctx.request.url).searchParams;
  const p = params.get('league');
  const league = isLeagueKey(p) ? p : 'isr';
  const asked = params.get('round');
  // Short cache: a round can be in play. loadLeague keeps its own freshness rules.
  return cachedResponse(ctx, ctx.request, 30, async (): Promise<RoundsResponse> => {
    const res = await loadLeague(ctx, league);
    const all = res.data?.matches ?? [];
    const rounds = roundOrder(all);
    const current = currentRound(all, rounds);
    const round = asked && rounds.includes(asked) ? asked : current;
    const matches = await withFreshLive(
      all
        .filter((m) => m.round === round)
        .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
        .map((m) => ({ ...m, channels: [] })),
    );
    return { league, rounds, current, round, matches, updatedAt: new Date().toISOString(), sources: [res.status] };
  });
};

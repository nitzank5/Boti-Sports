// GET /api/standings?league=isr|epl|ucl
import type { StandingsResponse } from '../../shared/types';
import { isLeagueKey } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadLeague } from '../_lib/feeds';

export const onRequestGet: PagesFunction = (ctx) => {
  const param = new URL(ctx.request.url).searchParams.get('league');
  const league = isLeagueKey(param) ? param : 'isr';
  return cachedResponse(ctx, ctx.request, 600, async (): Promise<StandingsResponse> => {
    const res = await loadLeague(ctx, league);
    return {
      league,
      season: res.data?.season ?? null,
      groups: res.data?.groups ?? [],
      zones: res.data?.zones ?? [],
      // A saved copy from before leaderboards existed has none.
      scorers: res.data?.scorers ?? [],
      assists: res.data?.assists ?? [],
      updatedAt: new Date().toISOString(),
      sources: [res.status],
    };
  });
};

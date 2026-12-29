// GET /api/standings?league=isr|epl|ucl
import type { Match, StandingsResponse } from '../../shared/types';
import { isLeagueKey } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadLeague, withFreshLive } from '../_lib/feeds';
import { liveRows } from '../../shared/live-table';

export const onRequestGet: PagesFunction = (ctx) => {
  const param = new URL(ctx.request.url).searchParams.get('league');
  const league = isLeagueKey(param) ? param : 'isr';
  return loadLeague(ctx, league).then((res) => cachedResponse(ctx, ctx.request, ttlFor(res.data?.matches ?? []), async (): Promise<StandingsResponse> => {
    // Matches in play: the table as it stands now (the league feed lags; take each match's score).
    const matches = await withFreshLive(res.data?.matches ?? []);
    let live = false;
    const groups = (res.data?.groups ?? []).map((g) => {
      const rows = liveRows(g.rows, matches);
      if (rows) live = true;
      return rows ? { ...g, rows } : g;
    });
    return {
      league,
      live,
      season: res.data?.season ?? null,
      groups,
      zones: res.data?.zones ?? [],
      // A saved copy from before leaderboards existed has none.
      scorers: res.data?.scorers ?? [],
      assists: res.data?.assists ?? [],
      updatedAt: new Date().toISOString(),
      sources: [res.status],
    };
  }));
};

/** 30s while matches may be in play; otherwise 10 min, but not past the next kickoff. */
function ttlFor(matches: Pick<Match, 'kickoff' | 'status'>[], now = Date.now()): number {
  let ttl = 600;
  for (const m of matches) {
    if (m.status === 'post') continue;
    const t = Date.parse(m.kickoff);
    if (t <= now && now - t < 3 * 3600_000) return 30;
    if (t > now) ttl = Math.min(ttl, Math.ceil((t - now) / 1000) + 30);
  }
  return ttl;
}

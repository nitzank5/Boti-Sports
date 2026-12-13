// GET /api/today — today's matches (Jerusalem date) in the 3 leagues, live first, with TV channel.
import type { Match, TodayResponse } from '../../shared/types';
import { LEAGUE_KEYS } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadLeague, loadTv, withFreshLive } from '../_lib/feeds';
import { findChannels } from '../_lib/teams';
import { addDays, jerusalemDate } from '../_lib/time';

export const onRequestGet: PagesFunction = (ctx) =>
  cachedResponse(ctx, ctx.request, 30, async (): Promise<TodayResponse> => {
    const today = jerusalemDate();
    // Yesterday's TV file too: a match after midnight may be listed there.
    const [tv, ...leagues] = await Promise.all([loadTv(ctx, addDays(today, -1), 2), ...LEAGUE_KEYS.map((l) => loadLeague(ctx, l))]);

    let matches: Match[] = [];
    for (const res of leagues) {
      for (const m of res.data?.matches ?? []) {
        if (jerusalemDate(new Date(m.kickoff)) !== today && m.status !== 'live') continue;
        matches.push({ ...m, channels: findChannels(m, tv.items) });
      }
    }
    // The league feed can lag by minutes during play; take score/minute from each match.
    matches = await withFreshLive(matches);
    matches.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
    return {
      date: today,
      updatedAt: new Date().toISOString(),
      matches,
      tvAvailable: tv.items.length > 0,
      sources: [...leagues.map((r) => r.status), ...tv.sources],
    };
  });

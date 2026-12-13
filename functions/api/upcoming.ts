// GET /api/upcoming — matches after today (next 30 days), with TV channel where ONE already lists one.
// The frontend uses it for "upcoming matches" and "next match of my teams".
import type { Match, UpcomingResponse } from '../../shared/types';
import { LEAGUE_KEYS } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadLeague, loadTv } from '../_lib/feeds';
import { findChannels } from '../_lib/teams';
import { addDays, jerusalemDate } from '../_lib/time';

const DAYS_AHEAD = 30;
const TV_DAYS = 6; // ONE publishes ~5 days ahead

export const onRequestGet: PagesFunction = (ctx) =>
  cachedResponse(ctx, ctx.request, 600, async (): Promise<UpcomingResponse> => {
    const today = jerusalemDate();
    const last = addDays(today, DAYS_AHEAD);
    const [tv, ...leagues] = await Promise.all([
      loadTv(ctx, addDays(today, 1), TV_DAYS),
      ...LEAGUE_KEYS.map((l) => loadLeague(ctx, l)),
    ]);

    const matches: Match[] = [];
    for (const res of leagues) {
      for (const m of res.data?.matches ?? []) {
        if (m.status !== 'pre') continue;
        const day = jerusalemDate(new Date(m.kickoff));
        if (day <= today || day > last) continue;
        matches.push({ ...m, channels: findChannels(m, tv.items) });
      }
    }
    matches.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
    return { updatedAt: new Date().toISOString(), matches, sources: [...leagues.map((r) => r.status), ...tv.sources] };
  });

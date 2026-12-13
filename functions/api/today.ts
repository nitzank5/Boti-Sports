// GET /api/today[?date=YYYY-MM-DD] — one day's matches (Jerusalem date) in the 3 leagues, with TV channel.
// Without date: today, plus any match still live from last night. date may be DAY_RANGE days back/ahead.
import type { Match, TodayResponse } from '../../shared/types';
import { DAY_RANGE, LEAGUE_KEYS } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadLeague, loadTv, withFreshLive } from '../_lib/feeds';
import { findChannels } from '../_lib/teams';
import { addDays, jerusalemDate } from '../_lib/time';

/** The day asked for, or null if missing/out of range (-> today). */
export function pickDay(param: string | null, today: string): string {
  if (!param || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return today;
  return param >= addDays(today, -DAY_RANGE.back) && param <= addDays(today, DAY_RANGE.ahead) ? param : today;
}

export const onRequestGet: PagesFunction = (ctx) => {
  const today = jerusalemDate();
  const day = pickDay(new URL(ctx.request.url).searchParams.get('date'), today);
  // Today changes every minute during play; other days hardly at all.
  const ttl = day === today ? 30 : day < today ? 900 : 300;
  return cachedResponse(ctx, ctx.request, ttl, async (): Promise<TodayResponse> => {
    // The day before too: a match after midnight may be listed there.
    const past = day < today;
    const [tv, ...leagues] = await Promise.all([
      past ? null : loadTv(ctx, addDays(day, -1), 2),
      ...LEAGUE_KEYS.map((l) => loadLeague(ctx, l)),
    ]);

    let matches: Match[] = [];
    for (const res of leagues) {
      for (const m of res.data?.matches ?? []) {
        const onDay = jerusalemDate(new Date(m.kickoff)) === day;
        if (!onDay && !(day === today && m.status === 'live')) continue;
        matches.push({ ...m, channels: tv ? findChannels(m, tv.items) : [] });
      }
    }
    // The league feed can lag by minutes during play; take score/minute from each match.
    if (day === today) matches = await withFreshLive(matches);
    matches.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
    return {
      date: day,
      updatedAt: new Date().toISOString(),
      matches,
      // Past days: no TV schedule, so don't filter by channel. Days past the schedule's end: same.
      tvAvailable: !!tv && tv.items.some((b) => b.day === day || b.day === addDays(day, 1)),
      sources: [...leagues.map((r) => r.status), ...(tv?.sources ?? [])],
    };
  });
};

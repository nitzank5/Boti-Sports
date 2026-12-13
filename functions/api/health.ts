// GET /api/health — calls every parser live (no cache) and reports item counts.
// Use it to see which source broke. Not linked from the UI.
import { LEAGUE_KEYS } from '../../shared/types';
import { fetchOneLeague } from '../_lib/sources/one-league';
import { fetchOneTeam } from '../_lib/sources/one-team';
import { fetchOneNews } from '../_lib/sources/one-news';
import { fetchTelesport } from '../_lib/sources/telesport';
import { fetchWallaDay } from '../_lib/sources/walla';
import { fetchSport1, fetchSport1Opening } from '../_lib/sources/sport1';
import { fetchHaaretz } from '../_lib/sources/haaretz';
import { fetchYnet } from '../_lib/sources/ynet';
import { addDays, jerusalemDate } from '../_lib/time';

export const onRequestGet: PagesFunction = async () => {
  const checks: Record<string, () => Promise<number>> = {
    // Football broadcasts over 3 days: a nearly empty schedule (it happened at ONE) counts as broken.
    'walla tv (football matches, tomorrow)': async () => (await fetchWallaDay(addDays(jerusalemDate(), 1))).length,
    'telesport tv (football, 3 days)': async () => {
      const days = new Set([0, 1, 2].map((i) => addDays(jerusalemDate(), i)));
      return (await fetchTelesport()).filter((b) => b.football && days.has(b.day)).length;
    },
    'ynet': async () => (await fetchYnet()).length,
    'haaretz': async () => (await fetchHaaretz()).length,
    'sport1 article (opening)': async () => {
      const [first] = await fetchSport1('isr');
      return first ? (await fetchSport1Opening(Number(first.id.split(':')[1]))).length : 0;
    },
    'one-team (מכבי ת"א squad)': async () => (await fetchOneTeam(3)).squad.length,
    'one-team (מכבי ת"א matches)': async () => {
      const t = await fetchOneTeam(3);
      return t.recent.length + t.upcoming.length;
    },
  };
  for (const l of LEAGUE_KEYS) {
    checks[`one-league ${l} (matches)`] = async () => (await fetchOneLeague(l)).matches.length;
    checks[`one-league ${l} (top scorers)`] = async () => (await fetchOneLeague(l)).scorers.length;
    checks[`one-news ${l}`] = async () => (await fetchOneNews(l)).length;
    checks[`sport1 ${l}`] = async () => (await fetchSport1(l)).length;
  }
  const out: Record<string, string> = {};
  await Promise.all(
    Object.entries(checks).map(async ([name, fn]) => {
      try {
        const n = await fn();
        out[name] = n > 0 ? `ok (${n})` : 'EMPTY';
      } catch (e) {
        out[name] = `FAIL: ${e instanceof Error ? e.message : e}`;
      }
    }),
  );
  const sorted = Object.fromEntries(Object.entries(out).sort());
  return Response.json(sorted, { headers: { 'Cache-Control': 'no-store' } });
};

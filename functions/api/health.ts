// GET /api/health — calls every parser live (no cache) and reports item counts.
// Use it to see which source broke. Not linked from the UI.
import { LEAGUE_KEYS } from '../../shared/types';
import { fetchOneLeague } from '../_lib/sources/one-league';
import { fetchOneTeam } from '../_lib/sources/one-team';
import { fetchOneNews } from '../_lib/sources/one-news';
import { fetchOneTvDay } from '../_lib/sources/one-tv';
import { fetchSport1, fetchSport1Opening } from '../_lib/sources/sport1';
import { fetchHaaretz } from '../_lib/sources/haaretz';
import { fetchYnet } from '../_lib/sources/ynet';
import { jerusalemDate } from '../_lib/time';

export const onRequestGet: PagesFunction = async () => {
  const checks: Record<string, () => Promise<number>> = {
    'one-tv (today)': async () => (await fetchOneTvDay(jerusalemDate())).length,
    'ynet': async () => (await fetchYnet()).length,
    'haaretz': async () => (await fetchHaaretz()).length,
    'sport1 article (opening)': async () => {
      const [first] = await fetchSport1('isr');
      return first ? (await fetchSport1Opening(Number(first.id.split(':')[1]))).length : 0;
    },
    'one-team (מכבי ת"א squad)': async () => (await fetchOneTeam(3)).squad.length,
  };
  for (const l of LEAGUE_KEYS) {
    checks[`one-league ${l} (matches)`] = async () => (await fetchOneLeague(l)).matches.length;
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

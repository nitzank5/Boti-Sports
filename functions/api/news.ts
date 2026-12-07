// GET /api/news?league=isr|epl|ucl|all — merged Hebrew news, newest first.
import type { LeagueKey, NewsItem, NewsResponse, SourceStatus } from '../../shared/types';
import { isLeagueKey, LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { cachedResponse, fromSource, type SourceResult } from '../_lib/cache';
import { fetchOneNews } from '../_lib/sources/one-news';
import { fetchSport1 } from '../_lib/sources/sport1';
import { fetchWalla } from '../_lib/sources/walla';
import { fetchYnet } from '../_lib/sources/ynet';

const MAX_ITEMS = 60;

export const onRequestGet: PagesFunction = (ctx) => {
  const param = new URL(ctx.request.url).searchParams.get('league');
  const league: LeagueKey | 'all' = isLeagueKey(param) ? param : 'all';
  const leagues = league === 'all' ? LEAGUE_KEYS : [league];

  return cachedResponse(ctx, ctx.request, 600, async (): Promise<NewsResponse> => {
    const jobs: Promise<SourceResult<NewsItem[]>>[] = [];
    for (const l of leagues) {
      const n = LEAGUES[l].name;
      jobs.push(fromSource(ctx, `news:one:${l}`, `ONE · ${n}`, () => fetchOneNews(l)));
      jobs.push(fromSource(ctx, `news:sport1:${l}`, `ספורט 1 · ${n}`, () => fetchSport1(l)));
      jobs.push(fromSource(ctx, `news:walla:${l}`, `וואלה · ${n}`, () => fetchWalla(l)));
    }
    jobs.push(fromSource(ctx, 'news:ynet', 'ynet', fetchYnet));
    const results = await Promise.all(jobs);

    const byLink = new Map<string, NewsItem>();
    for (const r of results) {
      for (const item of r.data ?? []) {
        const wanted = item.leagues.filter((l) => leagues.includes(l));
        if (wanted.length === 0) continue;
        const key = item.link.replace(/[?#].*$/, '');
        const prev = byLink.get(key);
        if (prev) prev.leagues = [...new Set([...prev.leagues, ...wanted])];
        else byLink.set(key, { ...item, leagues: wanted });
      }
    }
    const items = [...byLink.values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, MAX_ITEMS);
    const sources: SourceStatus[] = results.map((r) => r.status);
    return { league, items, updatedAt: new Date().toISOString(), sources };
  });
};

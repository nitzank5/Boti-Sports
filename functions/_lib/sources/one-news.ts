// SOURCE: ONE news per league (ONE app API).
//   https://api.one.co.il/JSON/v6/Articles/League/{id}  (isr=1, epl=5, ucl=14)
// Item: { ID, Date (naive Jerusalem), Title: { Main, Secondary }, URL: { PC }, Photo[0].URL.MiniImage }
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchJson } from '../http';
import { toText, truncate } from '../text';
import { jerusalemLocalToIso } from '../time';
import { ONE_LEAGUE_IDS } from './one-league';

interface RawArticle {
  ID: number; Date: string; Title?: { Main?: string; Secondary?: string };
  URL?: { PC?: string }; Photo?: { URL?: { MiniImage?: string; MainImage?: string } }[];
}

export function parseOneNews(raw: any, league: LeagueKey): NewsItem[] {
  const items: RawArticle[] | undefined = raw?.Data?.Articles?.Items;
  if (!Array.isArray(items)) throw new Error('unexpected ONE articles format');
  return items.flatMap((a) => {
    const publishedAt = jerusalemLocalToIso(a.Date ?? '');
    const title = toText(a.Title?.Main);
    if (!publishedAt || !title || !a.ID) return [];
    return [{
      id: `one:${a.ID}`,
      title,
      summary: truncate(toText(a.Title?.Secondary), 220),
      link: a.URL?.PC || `https://www.one.co.il/Article/${a.ID}.html`,
      source: 'ONE',
      leagues: [league],
      publishedAt,
      image: a.Photo?.[0]?.URL?.MiniImage ?? a.Photo?.[0]?.URL?.MainImage ?? null,
    }];
  });
}

export async function fetchOneNews(league: LeagueKey): Promise<NewsItem[]> {
  return parseOneNews(await fetchJson(`https://api.one.co.il/JSON/v6/Articles/League/${ONE_LEAGUE_IDS[league]}`), league);
}

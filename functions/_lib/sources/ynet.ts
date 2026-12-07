// SOURCE: ynet sport RSS (one feed for all sports).
//   https://www.ynet.co.il/Integration/StoryRss3.xml
// No per-league feed, so items are classified:
//   link path /sport/israelisoccer -> isr, /sport/worldsoccer -> epl/ucl by keywords.
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchText } from '../http';
import { parseRss } from '../rss';
import { truncate } from '../text';
import { mentionsLeague } from '../teams';

export function parseYnet(xml: string): NewsItem[] {
  return parseRss(xml).flatMap((it) => {
    const t = Date.parse(it.pubDate);
    if (Number.isNaN(t)) return [];
    const text = `${it.title} ${it.description}`;
    const leagues: LeagueKey[] = [];
    if (it.link.includes('/sport/israelisoccer/') && mentionsLeague(text, 'isr')) leagues.push('isr');
    if (it.link.includes('/sport/worldsoccer/')) {
      if (mentionsLeague(text, 'ucl')) leagues.push('ucl');
      if (mentionsLeague(text, 'epl')) leagues.push('epl');
    }
    if (leagues.length === 0) return [];
    return [{
      id: `ynet:${it.link}`,
      title: it.title,
      summary: truncate(it.description, 220),
      link: it.link,
      source: 'ynet',
      leagues,
      publishedAt: new Date(t).toISOString(),
      image: it.image,
    }];
  });
}

export async function fetchYnet(): Promise<NewsItem[]> {
  return parseYnet(await fetchText('https://www.ynet.co.il/Integration/StoryRss3.xml'));
}

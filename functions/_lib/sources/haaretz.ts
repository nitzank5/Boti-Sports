// SOURCE: Haaretz all-articles RSS (the /srv/sport feed holds only ~10 items).
//   https://www.haaretz.co.il/srv/htz---all-articles
// Items are kept only under /sport/; classified like ynet:
//   /sport/israel-soccer/ -> isr, /sport/world-soccer/ -> epl/ucl by keywords.
// Times carry a real offset (+0200). Some articles are paywalled (.premium in the link).
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchText } from '../http';
import { parseRss } from '../rss';
import { decodeEntities, truncate } from '../text';
import { mentionsLeague } from '../teams';

// The feed's image is a 108x81 thumbnail; the image service resizes on request.
const biggerImage = (url: string | null) =>
  url ? decodeEntities(url).replace(/width=\d+&height=\d+/, 'width=400&height=300') : null;

export function parseHaaretz(xml: string): NewsItem[] {
  return parseRss(xml).flatMap((it) => {
    const t = Date.parse(it.pubDate);
    if (Number.isNaN(t)) return [];
    const text = `${it.title} ${it.description}`;
    const leagues: LeagueKey[] = [];
    if (it.link.includes('/sport/israel-soccer/') && mentionsLeague(text, 'isr')) leagues.push('isr');
    if (it.link.includes('/sport/world-soccer/')) {
      if (mentionsLeague(text, 'ucl')) leagues.push('ucl');
      if (mentionsLeague(text, 'epl')) leagues.push('epl');
    }
    if (leagues.length === 0) return [];
    return [{
      id: `haaretz:${it.link}`,
      title: it.title,
      summary: truncate(it.description, 220),
      link: it.link,
      source: 'הארץ',
      leagues,
      publishedAt: new Date(t).toISOString(),
      image: biggerImage(it.image),
    }];
  });
}

export async function fetchHaaretz(): Promise<NewsItem[]> {
  return parseHaaretz(await fetchText('https://www.haaretz.co.il/srv/htz---all-articles'));
}

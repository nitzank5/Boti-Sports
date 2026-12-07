// SOURCE: Walla Sport RSS, one feed per league.
//   https://rss.walla.co.il/feed/{id}   isr=157 (ליגת העל), epl=160 (ליגה אנגלית), ucl=166 (ליגת האלופות)
// QUIRK: pubDate is labelled "GMT" but is actually Israel local time.
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchText } from '../http';
import { parseRss } from '../rss';
import { truncate } from '../text';
import { jerusalemLocalToIso } from '../time';

const FEED: Record<LeagueKey, number> = { isr: 157, epl: 160, ucl: 166 };
const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

/** "Mon, 07 Dec 2026 09:23:00 GMT" (really Jerusalem time) -> ISO UTC */
export function wallaDate(s: string): string | null {
  const m = /(\d{1,2}) (\w{3}) (\d{4}) (\d{2}):(\d{2})(?::(\d{2}))?/.exec(s);
  if (!m || !MONTHS[m[2]]) return null;
  return jerusalemLocalToIso(`${m[3]}-${MONTHS[m[2]]}-${m[1].padStart(2, '0')}T${m[4]}:${m[5]}:${m[6] ?? '00'}`);
}

export function parseWalla(xml: string, league: LeagueKey): NewsItem[] {
  return parseRss(xml).flatMap((it) => {
    const publishedAt = wallaDate(it.pubDate);
    if (!publishedAt) return [];
    return [{
      id: `walla:${it.link}`,
      title: it.title,
      summary: truncate(it.description, 220),
      link: it.link,
      source: 'וואלה',
      leagues: [league],
      publishedAt,
      image: it.image,
    }];
  });
}

export async function fetchWalla(league: LeagueKey): Promise<NewsItem[]> {
  return parseWalla(await fetchText(`https://rss.walla.co.il/feed/${FEED[league]}`), league).slice(0, 15);
}

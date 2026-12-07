// SOURCE: Sport5 (ערוץ הספורט) — no RSS, so the league pages' HTML is parsed.
//   https://www.sport5.co.il/liga.aspx?FolderID={44,251,397}   (ליגת העל, ליגה אנגלית, ליגת האלופות)
// Each article in the list:
//   <h2><a href=".../articles.aspx?FolderID=..&docID=N">TITLE</a></h2>
//   <p class="abstract|h3"><a ...>SUMMARY</a></p> ... <em class="date">12:06 - 07.12.26</em>  (or "07.12.26 - 10:44")
//   image elsewhere: <a href="...docID=N" ...><img ... data-src="URL">
// Most fragile source: if the site's markup changes, fix only this file.
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchText } from '../http';
import { toText, truncate } from '../text';
import { jerusalemLocalToIso } from '../time';

const FOLDER: Record<LeagueKey, number> = { isr: 44, epl: 251, ucl: 397 };

// Sport5 writes the Hebrew geresh as a backtick ("ג`ון").
const clean = (s: string) => toText(s).replace(/`/g, "'");

/** "12:06 - 07.12.26" or "07.12.26 - 10:44" (Israel time) -> ISO UTC */
export function sport5Date(s: string): string | null {
  const d = /(\d{1,2})\.(\d{1,2})\.(\d{2,4})/.exec(s);
  const t = /(\d{1,2}):(\d{2})/.exec(s);
  if (!d || !t) return null;
  const year = d[3].length === 2 ? `20${d[3]}` : d[3];
  return jerusalemLocalToIso(`${year}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}T${t[1].padStart(2, '0')}:${t[2]}:00`);
}

export function parseSport5(html: string, league: LeagueKey): NewsItem[] {
  const out: NewsItem[] = [];
  const seen = new Set<string>();
  const re = /<h2[^>]*>\s*<a href="([^"]*articles\.aspx\?FolderID=\d+&(?:amp;)?docID=(\d+))"[^>]*>([\s\S]*?)<\/a>\s*<\/h2>/gi;
  for (const m of html.matchAll(re)) {
    const [, href, docId, rawTitle] = m;
    if (seen.has(docId)) continue;
    seen.add(docId);
    const after = html.slice(m.index! + m[0].length, m.index! + m[0].length + 2500);
    const summary = /<p class="(?:abstract|h3)">\s*<a[^>]*>([\s\S]*?)<\/a>/i.exec(after)?.[1] ?? '';
    const date = /<em class="date">([\s\S]*?)<\/em>/i.exec(after)?.[1] ?? '';
    const publishedAt = sport5Date(toText(date));
    const title = clean(rawTitle);
    if (!publishedAt || !title) continue;
    const image = new RegExp(`docID=${docId}"[^>]*>\\s*<img[^>]*data-src="([^"]+)"`, 'i').exec(html)?.[1] ?? null;
    const link = href.replace(/&amp;/g, '&');
    out.push({
      id: `sport5:${docId}`,
      title,
      summary: truncate(clean(summary), 220),
      link: link.startsWith('http') ? link : `https://www.sport5.co.il${link.startsWith('/') ? '' : '/'}${link}`,
      source: 'ספורט 5',
      leagues: [league],
      publishedAt,
      image,
    });
  }
  if (out.length === 0) throw new Error('no articles found (markup changed?)');
  return out;
}

export async function fetchSport5(league: LeagueKey): Promise<NewsItem[]> {
  return parseSport5(await fetchText(`https://www.sport5.co.il/liga.aspx?FolderID=${FOLDER[league]}`), league).slice(0, 15);
}

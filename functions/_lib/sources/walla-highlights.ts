// SOURCE: Walla Sports, "תקצירים" category — match reports with the highlights video.
//   https://sports.walla.co.il/category/12928   (list: title, summary, date)
//   https://sports.walla.co.il/item/{id}        (picture and video, only for items not seen before)
// The video: the article's schema.org VideoObject contentUrl, an HLS stream Walla serves to any site.
// Football only (a basketball score is two digits), and only our competitions: a match between
// two Ligat Ha'Al teams (the cup when the text says גביע) or two Premier League teams.
import type { Highlight } from '../../../shared/types';
import { norm, searchTerms, TEAMS } from '../../../shared/teams';
import { fetchText } from '../http';
import { jerusalemLocalToIso } from '../time';

const unescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const text = (s: string) => unescape(s.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Teams named in the text, in order, for one league; Hebrew prefixes allowed ("מארסנל", "ולליברפול"). */
function teamsIn(t: string, league: 'isr' | 'epl'): number[] {
  const n = ` ${norm(t)} `;
  const found: { id: number; at: number }[] = [];
  for (const team of TEAMS) {
    if (!team.leagues.includes(league)) continue;
    const at = Math.min(
      ...searchTerms(team).map((term) => new RegExp(`\\s[ומלבהשכ]{0,2}${esc(term)}(?=\\s)`).exec(n)?.index ?? Infinity),
    );
    if (Number.isFinite(at)) found.push({ id: team.id, at });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.id);
}

export function parseList(html: string): Highlight[] {
  if (!html.includes('/item/')) throw new Error('unexpected Walla page (format changed?)');
  const out: Highlight[] = [];
  for (const m of html.matchAll(/<a href="https:\/\/sports\.walla\.co\.il\/item\/(\d+)"[^>]*>(?:<style[^>]*>[^<]*<\/style>)?<article[\s\S]*?<h3>([\s\S]*?)<\/h3>(?:<p>([\s\S]*?)<\/p>)?[\s\S]*?class="pub-date"[^>]*>(\d{2}):(\d{2}) (\d{2})\/(\d{2})\/(\d{4})</g)) {
    const [, id, h3, p, hh, mi, dd, mo, yyyy] = m;
    const title = text(h3).replace(/\s*\|\s*צפו\s*$/, '');
    const summary = p ? text(p) : '';
    const all = `${title} ${summary}`;
    if (!/(^|[^\d])\d:\d([^\d]|$)/.test(all)) continue; // football score, not 74:69
    const isr = teamsIn(all, 'isr');
    const epl = teamsIn(all, 'epl');
    const league = epl.length >= 2 ? 'epl' : isr.length >= 2 ? (/גביע/.test(all) ? 'cup' : 'isr') : null;
    if (!league) continue;
    const published = jerusalemLocalToIso(`${yyyy}-${mo}-${dd} ${hh}:${mi}`);
    if (!published) continue;
    out.push({
      id: `walla:${id}`,
      source: 'walla',
      league,
      title,
      summary,
      published,
      teams: league === 'epl' ? epl : isr,
      url: `https://sports.walla.co.il/item/${id}`,
    });
  }
  return out;
}

/** The article's picture and highlights video (HLS); null when missing. */
export function parseMedia(html: string): { image: string | null; video: string | null } {
  return {
    image: /<meta property="og:image" content="([^"]+)"/.exec(html)?.[1] ?? null,
    video: /"contentUrl":\s*"(https:[^"]+\.m3u8)"/.exec(html)?.[1] ?? null,
  };
}

export const fetchWallaList = async () =>
  parseList(await fetchText('https://sports.walla.co.il/category/12928?r=1', { timeoutMs: 6000 }));
export const fetchWallaMedia = (url: string) => fetchText(url, { timeoutMs: 4000 }).then(parseMedia, () => null);

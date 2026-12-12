// SOURCE: Sport1 (ספורט 1, now sport1.maariv.co.il) — WordPress REST API.
//   The RSS feed (/feed/) is disabled; the REST API works.
//   https://sport1.maariv.co.il/wp-json/wp/v2/posts?categories={cat}
//   Categories: ligat-haal=1190, premier-league=1196, champions-league=1200
import type { LeagueKey, NewsItem } from '../../../shared/types';
import { fetchJson } from '../http';
import { toText, truncate } from '../text';

const PREVIEW_PARAGRAPHS = 3;
const PREVIEW_MAX_CHARS = 900;

const CATEGORY: Record<LeagueKey, number> = { isr: 1190, epl: 1196, ucl: 1200 };

interface RawPost {
  id: number; date_gmt: string; link: string; title?: { rendered?: string }; excerpt?: { rendered?: string };
  yoast_head_json?: { og_image?: { url?: string }[] };
}

export function parseSport1(raw: unknown, league: LeagueKey): NewsItem[] {
  if (!Array.isArray(raw)) throw new Error('unexpected Sport1 format');
  return (raw as RawPost[]).flatMap((p) => {
    const title = toText(p.title?.rendered);
    if (!title || !p.link || !p.date_gmt) return [];
    return [{
      id: `sport1:${p.id}`,
      title,
      summary: truncate(toText(p.excerpt?.rendered), 600),
      link: p.link,
      source: 'ספורט 1',
      leagues: [league],
      publishedAt: new Date(p.date_gmt + 'Z').toISOString(),
      image: p.yoast_head_json?.og_image?.[0]?.url ?? null,
    }];
  });
}

export async function fetchSport1(league: LeagueKey): Promise<NewsItem[]> {
  const fields = 'id,date_gmt,link,title,excerpt,yoast_head_json.og_image';
  const url = `https://sport1.maariv.co.il/wp-json/wp/v2/posts?categories=${CATEGORY[league]}&per_page=15&_fields=${fields}`;
  return parseSport1(await fetchJson(url), league);
}

/** The first few text paragraphs of a post, for a short preview (never the whole article). */
export function parseSport1Opening(raw: unknown): string[] {
  const html = (raw as { content?: { rendered?: string } } | null)?.content?.rendered;
  if (typeof html !== 'string') throw new Error('unexpected Sport1 post format');
  const out: string[] = [];
  let chars = 0;
  for (const m of html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
    const t = toText(m[1]);
    if (t.length < 25) continue; // captions, "read more", empty lines
    if (chars + t.length > PREVIEW_MAX_CHARS) {
      if (out.length === 0) out.push(truncate(t, PREVIEW_MAX_CHARS));
      break;
    }
    out.push(t);
    chars += t.length;
    if (out.length >= PREVIEW_PARAGRAPHS) break;
  }
  return out;
}

export async function fetchSport1Opening(id: number): Promise<string[]> {
  return parseSport1Opening(await fetchJson(`https://sport1.maariv.co.il/wp-json/wp/v2/posts/${id}?_fields=content`));
}

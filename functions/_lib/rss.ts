// Minimal RSS 2.0 reader (regex based; Workers have no DOMParser).
import { decodeEntities, toText } from './text';

export interface RssItem {
  title: string;
  link: string;
  description: string; // plain text
  pubDate: string; // raw string
  image: string | null;
}

function tag(block: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block);
  if (!m) return null;
  return m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim();
}

export function parseRss(xml: string): RssItem[] {
  if (!/<rss[\s>]|<channel[\s>]/i.test(xml)) throw new Error('not an RSS document');
  const items: RssItem[] = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const block = m[0];
    const rawDesc = tag(block, 'description') ?? '';
    const enclosure = /<enclosure[^>]*url="([^"]+)"/i.exec(block)?.[1];
    const media = /<media:content[^>]*url="([^"]+)"/i.exec(block)?.[1];
    const img = /<img[^>]*src=['"]([^'"]+)['"]/i.exec(rawDesc)?.[1];
    items.push({
      title: toText(tag(block, 'title')),
      link: decodeEntities(tag(block, 'link') ?? '').trim(),
      description: toText(rawDesc),
      pubDate: toText(tag(block, 'pubDate')),
      image: enclosure ?? media ?? img ?? null,
    });
  }
  return items.filter((i) => i.title && i.link);
}

// SOURCE: Telesport TV schedule (Israeli sports channels), ~5 days ahead.
//   https://www.telesport.co.il/broadcasts  (public page; robots.txt disallows /api/, so we read the page)
// The page is Next.js: the schedule is embedded as JSON objects in the self.__next_f.push(...) payload:
//   { tv_id, media_name, media_image, branch_id (1 = football), branch_name, title: "Home - Away",
//     timeStr, dateKey: "YYYY-MM-DD" (Jerusalem), dayLabel, timestamp (ms, real UTC) }
// No competition name per broadcast. Replaced ONE's schedule, which went nearly empty in Dec 2026.
import type { Broadcast } from '../../../shared/types';
import { fetchText } from '../http';

interface RawItem {
  media_name?: string; media_image?: string; branch_id?: number; title?: string; dateKey?: string; timestamp?: number;
}

const FOOTBALL_BRANCH = 1;

/** Stable numeric id from the broadcast's identity (the source has none: tv_id is 0). */
function hashId(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The text of all self.__next_f.push([1, "..."]) chunks, unescaped and joined. */
function nextPayload(html: string): string {
  let out = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)) {
    try {
      out += JSON.parse(`"${m[1]}"`);
    } catch {
      /* a chunk we can't decode: skip it */
    }
  }
  return out;
}

export function parseTelesport(html: string): Broadcast[] {
  const payload = nextPayload(html);
  const seen = new Set<number>();
  const out: Broadcast[] = [];
  for (const m of payload.matchAll(/\{"tv_id":[^{}]*\}/g)) {
    let it: RawItem;
    try {
      it = JSON.parse(m[0]);
    } catch {
      continue;
    }
    const title = (it.title ?? '').replace(/\s+/g, ' ').trim();
    const channel = (it.media_name ?? '').trim();
    if (!title || !channel || typeof it.timestamp !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(it.dateKey ?? '')) continue;
    const id = hashId(`${it.timestamp}|${channel}|${title}`);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title,
      competition: '',
      event: title,
      start: new Date(it.timestamp).toISOString(),
      day: it.dateKey!,
      channel: { name: channel, logo: it.media_image || null },
      football: it.branch_id === FOOTBALL_BRANCH,
    });
  }
  if (out.length === 0) throw new Error('no broadcasts found in the Telesport page (format changed?)');
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export async function fetchTelesport(): Promise<Broadcast[]> {
  return parseTelesport(await fetchText('https://www.telesport.co.il/broadcasts'));
}

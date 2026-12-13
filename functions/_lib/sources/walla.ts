// SOURCE: Walla TV guide, sports genre — one page per day.
//   https://tv-guide.walla.co.il/?ts=YYYY-MM-DD&genre=4   (robots.txt allows it)
// The page embeds its data as window.loadDataState = "<lz-string base64>" of a URI-encoded JSON.
// channels[].schedule[]: { start_time, end_time (naive Jerusalem), title_name, synopsis }.
// Caveats (checked Dec 2026): no Sport 1 / 5 Stars / Sport 5 Live, many replays with no flag,
// and the start time is often the studio pre-show. So it only supplements Telesport (see tv.ts).
import { decompressFromBase64 } from 'lz-string';
import type { Broadcast } from '../../../shared/types';
import { fetchText } from '../http';
import { hashId } from '../text';
import { jerusalemDate, jerusalemLocalToIso } from '../time';

interface RawProgram { id?: number; start_time?: string; end_time?: string; title_name?: string; synopsis?: string }
interface RawChannel { channel_name?: string; schedule?: RawProgram[] }

/** Walla channel names -> the names Telesport uses (and the site shows). */
const CHANNEL_NAMES: Record<string, string> = {
  'ערוץ הספורט': 'ספורט 5',
  'ספורט 5+': 'ספורט 5+',
  '5MAX': 'ספורט 5 מקס',
  'ספורט 2': 'ספורט 2',
  'SPORT 3 HD': 'ספורט 3',
  'SPORT 4': 'ספורט 4',
  'ספורט 6 HD': 'ספורט 6',
  'ערוץ ONE': 'ONE',
  'ONE 2 HD': 'ONE 2',
  'EUROSPORT 2': 'יורוספורט 2',
};

/** A full match is at least this long; shorter slots are recaps, previews and magazines. */
const MIN_MATCH_MINUTES = 75;
const OTHER_SPORT = /כדורסל|(?:^|\s)סל(?:$|\s)|NBA|NHL|הוקי|טניס|פאדל|יורוליג|פוטבול|אגרוף|UFC|כדוריד|כדורעף/;
const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "ל. אנגלית 26/27" -> "ליגה אנגלית", "ליגת ווינר 26/27" -> "ליגת ווינר". */
export function wallaCompetition(title: string): string {
  return clean(title.replace(/^ל\.\s*/, 'ליגה ').replace(/\s*\d{2,4}\/\d{2}\s*$/, '').replace(/\s+\d{4}$/, ''));
}

/** "Home - Away" from the synopsis, or null if it isn't a match. */
export function wallaEvent(synopsis: string): string | null {
  const s = clean(synopsis).replace(/^כדורגל\.\s*/, '');
  const host = /:\s*(.+?)\s+מארחת את\s+(.+?)\.(?:\s|$)/.exec(s);
  if (host) return `${host[1]} - ${host[2]}`;
  const vs = /^(.+?)\s+(?:-|נגד)\s+(.+?)[,.](?:\s|$)/.exec(s);
  if (vs && vs[1].length <= 30 && vs[2].length <= 30) return `${vs[1]} - ${vs[2]}`;
  return null;
}

/** A Walla broadcast with the round number from its synopsis ("מחזור 15"), when given. */
export type WallaBroadcast = Broadcast & { round?: number };

/** Drop broadcasts from an older round than the latest one listed for the same competition
 *  (ONE 2 airs last round's games again). Then forget the round. */
export function dropOldRounds(items: WallaBroadcast[]): Broadcast[] {
  const latest = new Map<string, number>();
  for (const b of items) if (b.round) latest.set(b.competition, Math.max(latest.get(b.competition) ?? 0, b.round));
  return items
    .filter((b) => !b.round || b.round >= (latest.get(b.competition) ?? 0))
    .map(({ round: _round, ...b }) => b);
}

/** Football match broadcasts of one day's page (replays included; see dedupe in tv.ts). */
export function parseWalla(html: string): WallaBroadcast[] {
  const m = /window\.loadDataState\s*=\s*"([^"]+)"/.exec(html);
  if (!m) throw new Error('no data in the Walla page (format changed?)');
  const text = decompressFromBase64(m[1]);
  if (!text) throw new Error('could not decompress the Walla page data');
  const state = JSON.parse(decodeURIComponent(text)) as Record<string, { data?: { channels?: { data?: RawChannel[] } } }>;
  const key = Object.keys(state).find((k) => k.startsWith('TvGuideIndex'));
  const channels = key ? state[key].data?.channels?.data : undefined;
  if (!Array.isArray(channels)) throw new Error('no channels in the Walla page data');

  const out: WallaBroadcast[] = [];
  for (const ch of channels) {
    const name = clean(ch.channel_name);
    for (const p of ch.schedule ?? []) {
      const title = clean(p.title_name);
      const synopsis = clean(p.synopsis);
      if (OTHER_SPORT.test(title) || OTHER_SPORT.test(synopsis.slice(0, 40))) continue;
      const footballish = synopsis.startsWith('כדורגל') || /^(?:ל\.|ליגה|ליגת|גביע|ה?ליגה)/.test(title);
      if (!footballish) continue;
      const event = wallaEvent(synopsis);
      const start = jerusalemLocalToIso((p.start_time ?? '').replace(' ', 'T'));
      const end = jerusalemLocalToIso((p.end_time ?? '').replace(' ', 'T'));
      if (!event || event.includes(',') || !start || !end) continue;
      if (Date.parse(end) - Date.parse(start) < MIN_MATCH_MINUTES * 60_000) continue;
      const competition = wallaCompetition(title);
      out.push({
        id: hashId(`walla|${start}|${name}|${event}`),
        title: `${competition}: ${event}`,
        competition,
        event,
        start,
        day: jerusalemDate(new Date(start)),
        channel: { name: CHANNEL_NAMES[name] ?? name, logo: null },
        football: true,
        round: Number(/מחזור (\d+)/.exec(synopsis)?.[1]) || undefined,
      });
    }
  }
  return out;
}

export async function fetchWallaDay(ymd: string): Promise<WallaBroadcast[]> {
  return parseWalla(await fetchText(`https://tv-guide.walla.co.il/?ts=${ymd}&genre=4`, { timeoutMs: 8000 }));
}

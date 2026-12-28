// SOURCE: YouTube feed of the league's official channel — Ligat Ha'Al match highlights. No key.
//   https://www.youtube.com/feeds/videos.xml?playlist_id=UULF{channel id without "UC"}
//   ("UULF" = the channel's uploads without Shorts, newest first, last 15.)
// IPFL, the league's own channel (Hebrew titles, also the second league).
// (Sky Sports' Premier League highlights were tried and are blocked in Israel.)
import type { Highlight } from '../../../shared/types';
import { norm, TEAMS } from '../../../shared/teams';
import { fetchText } from '../http';

const IPFL = 'UCxjaVFauWASy0CuJfHKZeiw';

interface Entry { id: string; title: string; published: string }

const unescape = (s: string) =>
  s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

export function parseFeed(xml: string): Entry[] {
  if (!xml.includes('<feed')) throw new Error('unexpected YouTube feed (format changed?)');
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => ({
    id: /<yt:videoId>([^<]+)</.exec(e)?.[1] ?? '',
    title: unescape(/<title>([^<]*)</.exec(e)?.[1] ?? ''),
    published: /<published>([^<]+)</.exec(e)?.[1] ?? '',
  })).filter((e) => e.id && e.published);
}

const isrTeam = (name: string) => {
  const n = norm(name);
  return TEAMS.find((t) => t.leagues.includes('isr') && [t.name, ...t.aliases].some((a) => norm(a) === n));
};

/** "מחזור 15 | תקציר: מכבי חיפה - מכבי ת"א 1-0" → that match; extended cuts, the second league and the rest are dropped. */
export function isrHighlight(e: Entry): Highlight | null {
  const m = /\|\s*תקציר:\s*(.+?)\s+-\s+(.+?)\s+(\d+\s*[-:]\s*\d+)\s*$/.exec(e.title);
  if (!m) return null;
  const home = isrTeam(m[1]);
  const away = isrTeam(m[2]);
  if (!home || !away) return null;
  return { id: e.id, source: 'youtube', league: 'isr', title: `${home.name} - ${away.name} ${m[3].replace(/\s/g, '')}`, published: e.published, teams: [home.id, away.id] };
}

export const fetchHighlights = async (): Promise<Highlight[]> =>
  parseFeed(await fetchText(`https://www.youtube.com/feeds/videos.xml?playlist_id=UULF${IPFL.slice(2)}`, { timeoutMs: 5000 }))
    .map(isrHighlight)
    .filter((h): h is Highlight => !!h);

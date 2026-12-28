// SOURCE: YouTube feeds of official channels — match highlights. No key.
//   https://www.youtube.com/feeds/videos.xml?playlist_id=UULF{channel id without "UC"}
//   ("UULF" = the channel's uploads without Shorts, newest first, last 15.)
// Ligat Ha'Al: IPFL, the league's own channel (Hebrew titles, also the second league).
// Premier League: Sky Sports Premier League (English titles, "Home 1-1 Away").
import type { Highlight } from '../../../shared/types';
import { norm, TEAMS } from '../../../shared/teams';
import { fetchText } from '../http';

export const CHANNELS = { isr: 'UCxjaVFauWASy0CuJfHKZeiw', epl: 'UCNAf1k0yIjyGu3k9BwAg3lg' } as const;

/** Premier League team id → names as Sky writes them (add promoted teams each summer). */
const EN: Record<number, string[]> = {
  49: ['Arsenal'], 62: ['Aston Villa', 'Villa'], 5838: ['Bournemouth'], 5853: ['Brentford'], 4864: ['Brighton'],
  51: ['Chelsea'], 53: ['Coventry'], 4720: ['Crystal Palace', 'Palace'], 55: ['Everton'], 4658: ['Fulham'],
  5248: ['Hull'], 63: ['Ipswich'], 57: ['Leeds'], 64: ['Liverpool'], 65: ['Man City', 'Manchester City'],
  56: ['Man Utd', 'Manchester United', 'Man United'], 61: ['Newcastle'], 4717: ["Nott'm Forest", 'Nottingham Forest', 'Forest'],
  52: ['Sunderland'], 68: ['Tottenham', 'Spurs'], 
};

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

const eplTeam = (name: string) => {
  const n = name.trim().toLowerCase();
  const id = Object.entries(EN).find(([, names]) => names.some((x) => x.toLowerCase() === n))?.[0];
  return id ? TEAMS.find((t) => t.id === Number(id)) : undefined;
};

/** "Rashford stunner! 🔥 | Man Utd 2-0 Forest | Premier League Highlights" → Hebrew "מנצ'סטר יונייטד 2-0 נוטינגהאם פורסט". */
export function eplHighlight(e: Entry): Highlight | null {
  if (!/Premier League Highlights\s*$/i.test(e.title)) return null;
  const parts = e.title.split('|').map((p) => p.trim());
  const m = parts.map((p) => /^(.+?)\s+(\d+)\s*-\s*(\d+)\s+(.+)$/.exec(p)).find(Boolean);
  if (!m) return null;
  const home = eplTeam(m[1]);
  const away = eplTeam(m[4]);
  const title = `${home?.name ?? m[1]} - ${away?.name ?? m[4]} ${m[2]}-${m[3]}`;
  return { id: e.id, source: 'youtube', league: 'epl', title, published: e.published, teams: [home?.id, away?.id].filter((x): x is number => !!x) };
}

const feed = (channel: string) => `https://www.youtube.com/feeds/videos.xml?playlist_id=UULF${channel.slice(2)}`;
export const fetchHighlights = async (league: 'isr' | 'epl'): Promise<Highlight[]> =>
  parseFeed(await fetchText(feed(CHANNELS[league]), { timeoutMs: 5000 }))
    .map(league === 'isr' ? isrHighlight : eplHighlight)
    .filter((h): h is Highlight => !!h);

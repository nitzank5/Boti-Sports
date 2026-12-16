// Share to WhatsApp: a ready-made message with a link.
import type { Match, NewsItem } from '../../shared/types';
import { COMPS } from '../../shared/types';
import { fmtDay, fmtTime, jerusalemYmd } from './format';

const SITE = 'https://boti-sports.pages.dev';

/** Score for Hebrew (RTL) text: "home a-h away" reads correctly right-to-left. */
const scoreLine = (m: Match) => `${m.home.name} ${m.away.score ?? 0}-${m.home.score ?? 0} ${m.away.name}`;

export function matchShareText(m: Match): string {
  const comp = `${COMPS[m.league].name}${m.round ? ` · ${m.round}` : ''}`;
  const head =
    m.status === 'live'
      ? `🔴 חי${m.minute ? ` (${m.minute})` : ''}: ${scoreLine(m)}`
      : m.status === 'post'
        ? `🏁 סיום: ${scoreLine(m)}`
        : `⚽ ${m.home.name} נגד ${m.away.name}\n${fmtDay(jerusalemYmd(new Date(m.kickoff)))} · ${fmtTime(m.kickoff)}`;
  return `${head}\n${comp}\n${SITE}/?match=${m.id}#today`;
}

/** Articles link to the source site: it always works, and WhatsApp shows its picture. */
export function articleShareText(n: NewsItem): string {
  return `📰 ${n.title}\n${n.link}`;
}

export function shareToWhatsApp(text: string) {
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

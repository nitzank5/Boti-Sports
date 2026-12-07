// SOURCE: ONE TV schedule (Israeli sports channels).
//   https://www.one.co.il/api/tv-schedule/DD-MM-YYYY  -> JSON array
//   Found in the JS of https://www.one.co.il/broadcasts
// Item: { id, name: "Competition: Home - Away", time: naive Jerusalem, channel, channelLogo, isLive }
// Data exists only ~5 days ahead; later days return [].
import type { Broadcast } from '../../../shared/types';
import { fetchJson } from '../http';
import { jerusalemDate, jerusalemLocalToIso, toDmy } from '../time';

interface RawItem { id: number; name: string; time: string; channel?: string; channelLogo?: string }

// Not football if any of these appear in the competition/title.
const OTHER_SPORT =
  /(?:^|[\s:])סל(?:$|[\s:])|כדורסל|יורוליג|יורוקאפ|נ\.ב\.א|NBA|פיב"א|טניס|כדוריד|כדורעף|פורמולה|UFC|MMA|אגרוף|One Championship|פוטבול|אתלטיקה|שחייה|ג'ודו|אופניים|גולף|סנוקר|דארטס|הוקי|בייסבול|שיחת היום|מכללות/i;
const FOOTBALL =
  /ליגה|ליגת|גביע|צ'מפיונשיפ|מונדיאל|יורו|נבחרת|קונפרנס|סופרקאפ|סופר קאפ|בונדסליגה|סרייה|לה ליגה|מוקדמות|כדורגל/;

export function isFootball(title: string): boolean {
  return FOOTBALL.test(title) && !OTHER_SPORT.test(title);
}

export function parseOneTv(raw: unknown): Broadcast[] {
  if (!Array.isArray(raw)) throw new Error('unexpected ONE tv format');
  const out: Broadcast[] = [];
  for (const it of raw as RawItem[]) {
    const start = typeof it.time === 'string' ? jerusalemLocalToIso(it.time) : null;
    if (!start || !it.name) continue;
    const title = it.name.replace(/\s+/g, ' ').trim();
    const i = title.indexOf(':');
    const competition = i > 0 ? title.slice(0, i).trim() : '';
    const event = i > 0 ? title.slice(i + 1).trim() : title;
    out.push({
      id: it.id,
      title,
      competition,
      event,
      start,
      day: jerusalemDate(new Date(start)),
      channel: { name: (it.channel ?? '').trim() || 'אחר', logo: it.channelLogo ?? null },
      football: isFootball(title),
    });
  }
  return out;
}

/** One calendar day (Jerusalem). Note: a day's file may include early hours of the next day. */
export async function fetchOneTvDay(ymd: string): Promise<Broadcast[]> {
  return parseOneTv(await fetchJson(`https://www.one.co.il/api/tv-schedule/${toDmy(ymd)}`));
}

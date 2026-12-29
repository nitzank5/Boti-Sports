// ONE: Opta's match preview, for its past meetings (Ligat Ha'Al only: other competitions have no Opta tab).
//   https://www.one.co.il/api/match/{id}/opta/1/MA8
// Found in the network calls of https://www.one.co.il/match/{id}. About 1MB: cache it for hours.
// previousMeetingsAnyComp.match lists every meeting Opta knows, newest first, with ONE's team ids.
import type { PastMeeting } from '../../../shared/types';
import { fetchJson } from '../http';

interface RawMeeting {
  date?: string;
  competitionName?: string;
  contestants?: { homeScore?: string; awayScore?: string; ONE?: { HomeTeam?: { ID?: number }; AwayTeam?: { ID?: number } } };
}
interface RawPreview { data?: { previousMeetingsAnyComp?: { match?: RawMeeting[] } } }

const COMPETITIONS: Record<string, string> = { "Ligat Ha'al": 'ליגת העל', 'State Cup': 'גביע המדינה', 'Toto Cup Ligat Al': 'גביע הטוטו' };

export function parseOptaMeetings(raw: RawPreview): PastMeeting[] {
  const out: PastMeeting[] = [];
  for (const m of raw.data?.previousMeetingsAnyComp?.match ?? []) {
    const c = m.contestants;
    const homeId = c?.ONE?.HomeTeam?.ID;
    const awayId = c?.ONE?.AwayTeam?.ID;
    const hs = Number(c?.homeScore);
    const as = Number(c?.awayScore);
    if (!homeId || !awayId || !m.date || c?.homeScore == null || c?.awayScore == null || !Number.isFinite(hs) || !Number.isFinite(as)) continue;
    out.push({ date: m.date.slice(0, 10), homeId, awayId, homeScore: hs, awayScore: as, competition: COMPETITIONS[m.competitionName ?? ''] ?? m.competitionName ?? null });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export const fetchOptaMeetings = async (matchId: number) =>
  parseOptaMeetings(await fetchJson<RawPreview>(`https://www.one.co.il/api/match/${matchId}/opta/1/MA8`, { timeoutMs: 6000 }));

// ONE: team statistics of a match (Opta data, Hebrew titles), for the leagues ESPN does not cover.
//   https://api.one.co.il/JSON/v6/Match/{id}/Statistics/
// Found in the network calls of https://www.one.co.il/match/{id}. Each side has a Stat list of
// { Type, Value }; the types we show are mapped below.
import type { MatchStats, StatKey } from '../../../shared/types';
import { fetchJson } from '../http';

const TYPES: Record<number, StatKey> = { 144: 'possession', 109: 'shots', 110: 'onTarget', 145: 'corners', 127: 'fouls', 129: 'offsides' };

/** Fewer stats than this: partial coverage, not shown. */
const FULL_COVERAGE = 20;

interface RawStat { Type: number; Value: number }
interface RawStats { Data?: { Statistics?: { Home?: { Stat?: RawStat[] }; Away?: { Stat?: RawStat[] } } } }

export function parseOneStats(raw: RawStats): MatchStats | null {
  const s = raw.Data?.Statistics;
  // Full coverage (Ligat Ha'Al) lists about 37 stats. The cup's few are unreliable (possession stuck
  // at 50-50, more shots on target than shots): show nothing rather than wrong figures.
  if ((s?.Home?.Stat?.length ?? 0) < FULL_COVERAGE) return null;
  const val = (list: RawStat[] | undefined, type: number) => list?.find((x) => x.Type === type)?.Value;
  const out: MatchStats = {};
  for (const [type, key] of Object.entries(TYPES)) {
    const home = val(s?.Home?.Stat, Number(type));
    const away = val(s?.Away?.Stat, Number(type));
    if (typeof home === 'number' && typeof away === 'number') out[key] = { home: Math.round(home), away: Math.round(away) };
  }
  // Before kickoff (or when ONE has no data for the match) everything is 0: show nothing.
  const any = Object.values(out).some((v) => v.home > 0 || v.away > 0);
  return any ? out : null;
}

export const fetchOneStats = async (id: number) =>
  parseOneStats(await fetchJson<RawStats>(`https://api.one.co.il/JSON/v6/Match/${id}/Statistics/`, { timeoutMs: 4000 }));

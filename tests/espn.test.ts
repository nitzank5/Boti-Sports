import { describe, expect, it } from 'vitest';
import { findEvent, parseSummary } from '../functions/_lib/sources/espn-match';

const ev = (id: string, date: string, home: string, away: string) => ({
  id,
  date,
  competitions: [{ competitors: [{ homeAway: 'home' as const, team: { id: home } }, { homeAway: 'away' as const, team: { id: away } }] }],
});
const sb = { events: [ev('1', '2026-12-27T19:00Z', '384', '359'), ev('2', '2026-12-27T19:00Z', '360', '393'), ev('3', '2026-12-27T15:00Z', '388', '363')] };

describe('ESPN match', () => {
  it('finds the event by teams (Palace - Arsenal), not by time alone', () => {
    expect(findEvent(sb, '2026-12-27T19:00:00.000Z', 4720, 49)).toBe('1');
    expect(findEvent(sb, '2026-12-27T19:00:00.000Z', 56, 4717)).toBe('2');
  });

  it('unknown team (promoted): the only event at that time, else nothing', () => {
    expect(findEvent(sb, '2026-12-27T15:00:00.000Z', 999, 51)).toBe('3');
    expect(findEvent(sb, '2026-12-27T19:00:00.000Z', 999, 49)).toBeNull();
  });

  it('bench without who came on; the six stats per side', () => {
    const d = parseSummary({
      rosters: [
        { homeAway: 'home', roster: [
          { starter: true, jersey: '1', athlete: { id: 'a', displayName: 'Dean Henderson' } },
          { starter: false, subbedIn: true, jersey: '22', athlete: { id: 'b', displayName: 'Strand Larsen' } },
          { starter: false, subbedIn: false, jersey: '11', athlete: { id: 'c', displayName: 'Dwight McNeil' } },
        ] },
        { homeAway: 'away', roster: [] },
      ],
      boxscore: { teams: [
        { homeAway: 'home', statistics: [{ name: 'possessionPct', displayValue: '33.5' }, { name: 'totalShots', displayValue: '6' }, { name: 'saves', displayValue: '6' }] },
        { homeAway: 'away', statistics: [{ name: 'possessionPct', displayValue: '66.5' }, { name: 'totalShots', displayValue: '9' }] },
      ] },
    });
    expect(d.bench.home).toEqual([{ id: 'c', name: 'Dwight McNeil', number: 11 }]);
    expect(d.stats).toEqual({ possession: { home: 33.5, away: 66.5 }, shots: { home: 6, away: 9 } });
  });

  it('before kickoff: no stats', () => {
    expect(parseSummary({ rosters: [], boxscore: { teams: [{ homeAway: 'home', statistics: [] }] } }).stats).toBeNull();
  });
});

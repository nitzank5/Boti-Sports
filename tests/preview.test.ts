import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseOptaMeetings } from '../functions/_lib/sources/opta-preview';
import { parseMeetings } from '../functions/_lib/sources/espn-match';
import { recordOf } from '../functions/api/preview';

// Hapoel Tel Aviv (5) - Hapoel Haifa (1): Opta's meetings, trimmed to the latest 4.
const opta = JSON.parse(readFileSync(new URL('./fixtures/opta-preview.json', import.meta.url), 'utf8'));

describe('match preview', () => {
  it('reads Opta meetings with ONE ids, newest first, competitions in Hebrew', () => {
    const list = parseOptaMeetings(opta);
    expect(list.map((x) => [x.date, x.homeId, x.homeScore, x.awayScore, x.awayId, x.competition])).toEqual([
      ['2026-08-30', 1, 0, 0, 5, 'ליגת העל'],
      ['2026-01-10', 1, 3, 3, 5, 'ליגת העל'],
      ['2025-09-27', 5, 1, 0, 1, 'ליגת העל'],
      ['2025-01-16', 1, 1, 2, 5, 'גביע המדינה'],
    ]);
    expect(parseOptaMeetings({ data: {} } as never)).toEqual([]); // not published yet
  });

  it('counts the record from the home team of this match', () => {
    expect(recordOf(parseOptaMeetings(opta), 5)).toEqual({ homeWins: 2, draws: 2, awayWins: 0, of: 4 });
    expect(recordOf([], 5)).toBeNull();
  });

  it('reads ESPN head-to-head with ONE ids (Hull 5248 - Leeds 57)', () => {
    const ev = (date: string, comp: string, h: string, hs: string, a: string, as: string) => ({
      date, competitionName: comp, statusType: { completed: true },
      competitors: [{ homeAway: 'home', score: hs, team: { id: h } }, { homeAway: 'away', score: as, team: { id: a } }],
    });
    const raw = { seasonseries: [{ type: 'head-to-head', events: [
      ev('2020-09-16T18:45:00Z', '2020-21 English Carabao Cup', '357', '1', '306', '1'),
      ev('2025-01-04T15:00:00Z', '2024-25 English League Championship', '306', '3', '357', '3'),
      ev('2024-08-31T14:00:00Z', '2024-25 English League Championship', '357', '2', '999', '0'), // unknown team: skipped
    ] }] };
    expect(parseMeetings(raw)).toEqual([
      { date: '2025-01-04', homeId: 5248, awayId: 57, homeScore: 3, awayScore: 3, competition: "צ'מפיונשיפ" },
      { date: '2020-09-16', homeId: 57, awayId: 5248, homeScore: 1, awayScore: 1, competition: 'גביע הליגה' },
    ]);
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseOneStats } from '../functions/_lib/sources/one-stats';

// Hapoel Tel Aviv - Hapoel Haifa, 19.12.2026 (trimmed to the stat lists).
const raw = JSON.parse(readFileSync(new URL('./fixtures/one-stats.json', import.meta.url), 'utf8'));

describe('ONE match statistics', () => {
  it('maps the six stats we show', () => {
    expect(parseOneStats(raw)).toEqual({
      possession: { home: 72, away: 28 },
      shots: { home: 19, away: 7 },
      onTarget: { home: 4, away: 1 },
      corners: { home: 9, away: 4 },
      fouls: { home: 13, away: 19 },
      offsides: { home: 0, away: 1 },
    });
  });

  it('shows nothing when all is zero (before kickoff), partial (the cup) or missing', () => {
    const side = (v: number) => ({ Stat: raw.Data.Statistics.Home.Stat.map((x: { Type: number }) => ({ ...x, Value: v })) });
    expect(parseOneStats({ Data: { Statistics: { Home: side(0), Away: side(0) } } })).toBeNull();
    const few = { Data: { Statistics: { Home: { Stat: [{ Type: 144, Value: 50 }, { Type: 109, Value: 6 }] }, Away: { Stat: [{ Type: 144, Value: 50 }, { Type: 109, Value: 3 }] } } } };
    expect(parseOneStats(few)).toBeNull();
    expect(parseOneStats({})).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import type { Match, StandingRow } from '../shared/types';
import { liveRows } from '../shared/live-table';

const NOW = Date.parse('2026-12-29T19:00:00Z');
const row = (teamId: number, position: number, points: number, played = 2, zone: string | null = null): StandingRow => ({
  position, teamId, name: `t${teamId}`, logo: null, played, wins: 0, draws: 0, losses: 0,
  goalsFor: 3, goalsAgainst: 3, goalDifference: 0, points, zoneColor: zone, zoneName: zone,
});
let nextId = 1;
const match = (home: number, away: number, status: Match['status'], hs: number | null = null, as: number | null = null, minsAgo = 60) => ({
  id: nextId++, kickoff: new Date(NOW - minsAgo * 60_000).toISOString(), status, minute: status === 'live' ? "67'" : null,
  home: { id: home, name: '', short: null, logo: null, score: hs }, away: { id: away, name: '', short: null, logo: null, score: as },
});
// Each team has 2 finished matches (rows.played = 2).
const history = [match(1, 2, 'post', 1, 1, 9000), match(3, 4, 'post', 0, 0, 9000), match(1, 3, 'post', 2, 2, 5000), match(2, 4, 'post', 1, 1, 5000)];
const rows = [row(1, 1, 6, 2, '#00f'), row(2, 2, 4), row(3, 3, 3), row(4, 4, 1, 2, '#f00')];

describe('live table', () => {
  it('is null when nothing is in play', () => {
    expect(liveRows(rows, [...history, match(4, 1, 'pre', null, null, -60)], NOW)).toBeNull();
  });

  it('adds the score in play, re-sorts, keeps zones on places and marks moves', () => {
    const t = liveRows(rows, [...history, match(4, 1, 'live', 3, 0), match(2, 3, 'live', 1, 1)], NOW)!;
    expect(t.map((r) => [r.teamId, r.position, r.points, r.move ?? 0])).toEqual([
      [1, 1, 6, 0], [2, 2, 5, 0], [4, 3, 4, 1], [3, 4, 4, -1],
    ]);
    expect(t[2]).toMatchObject({ played: 3, wins: 1, goalsFor: 6, goalDifference: 3, live: { goalsFor: 3, goalsAgainst: 0, minute: "67'" }, zoneColor: null });
    expect(t[3].zoneColor).toBe('#f00');
    expect(t[0]).toMatchObject({ played: 3, losses: 1, live: { goalsFor: 0, goalsAgainst: 3 }, zoneColor: '#00f' });
  });

  it('counts a match just finished that the table misses, but never twice', () => {
    const done = match(3, 4, 'post', 2, 0, 150);
    const live = match(1, 2, 'live', 0, 0);
    const t = liveRows(rows, [...history, done, live], NOW)!;
    expect(t.find((r) => r.teamId === 3)).toMatchObject({ played: 3, points: 6, position: 2, move: 1 }) // 1st: team 1, 7 points with its live draw;
    // The official table already counts both: nothing changes.
    const counted = rows.map((r) => ({ ...r, played: 3 }));
    const same = liveRows(counted, [...history, done, live], NOW)!;
    expect(same.map((r) => [r.teamId, r.played, r.points])).toEqual(counted.map((r) => [r.teamId, 3, r.points]));
    expect(same[0].live).toEqual({ goalsFor: 0, goalsAgainst: 0, minute: "67'" }); // the score still shows
  });
});

describe('live table, a team with an extra match (a qualifier)', () => {
  it('adds a match for both teams or for neither', () => {
    const outside = match(2, 99, 'post', 1, 0, 20000); // team 99 is not in the table: not counted
    const odd = rows.map((r) => (r.teamId === 4 ? { ...r, played: 5 } : r)); // the table and feed disagree on team 4
    const t = liveRows(odd, [...history, outside, match(4, 1, 'live', 3, 0), match(2, 3, 'live', 2, 0)], NOW)!;
    expect(t.map((r) => [r.teamId, r.played, r.points])).toEqual([[2, 3, 7], [1, 2, 6], [3, 3, 3], [4, 5, 1]]);
    expect(t.find((r) => r.teamId === 1)?.live).toMatchObject({ goalsFor: 0, goalsAgainst: 3 }); // still shows its score
  });
});

describe('live table, when the official table already counts the match in play', () => {
  it('replaces the stale score it counted with the current one (29.12: Maccabi Haifa 2-1, table at 1-1)', () => {
    // Team 1 vs team 4 in play, 2-1 now; the table counted it at 1-1 (played 3, +1 point, +1:+1 goals).
    const stale = rows.map((r) =>
      r.teamId === 1 ? { ...r, played: 3, draws: 1, points: 7, goalsFor: 4, goalsAgainst: 4 }
      : r.teamId === 4 ? { ...r, played: 3, draws: 1, points: 2, goalsFor: 2, goalsAgainst: 2 } : r); // its finished: 1:1
    const t = liveRows(stale, [...history, match(1, 4, 'live', 2, 1)], NOW)!;
    expect(t.find((r) => r.teamId === 1)).toMatchObject({ played: 3, points: 9, draws: 0, wins: 1, goalsFor: 5, goalsAgainst: 4, goalDifference: 1 });
    expect(t.find((r) => r.teamId === 4)).toMatchObject({ played: 3, points: 1, draws: 0, losses: 1, goalsFor: 2, goalsAgainst: 3 });
  });

  it('marks moves against the table before the matches in play', () => {
    // Team 3 (3 pts, 3rd) beats team 2 (4 pts, 2nd) 1-0; the table counted it at 0-0. Team 3 tops team 1 on goal difference.
    const stale = rows.map((r) =>
      r.teamId === 2 ? { ...r, played: 3, draws: 1, points: 5, goalsFor: 2, goalsAgainst: 2 } // finished: 2:2, so 0-0 counted
      : r.teamId === 3 ? { ...r, played: 3, draws: 1, points: 4, goalsFor: 2, goalsAgainst: 2 } : r);
    const t = liveRows(stale, [...history, match(2, 3, 'live', 0, 1)], NOW)!;
    expect(t.map((r) => [r.teamId, r.points, r.move ?? 0])).toEqual([[3, 6, 2], [1, 6, -1], [2, 4, -1], [4, 1, 0]]);
  });
});

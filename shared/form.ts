// Results from one team's point of view, for the team page "form" and match lists.
import type { TeamMatch } from './types';

export type Result = 'W' | 'D' | 'L';

/** Regular-time result for `teamId` (a shoot-out after a draw still counts as a draw). Null if not played. */
export function resultFor(m: TeamMatch, teamId: number): Result | null {
  const h = m.home.score;
  const a = m.away.score;
  if (h == null || a == null || m.live) return null;
  const [mine, theirs] = m.home.id === teamId ? [h, a] : [a, h];
  return mine > theirs ? 'W' : mine < theirs ? 'L' : 'D';
}

/** The last `n` results, oldest first (so the newest is at the end of the row). */
export function form(recent: TeamMatch[], teamId: number, n = 5): Result[] {
  return recent
    .map((m) => resultFor(m, teamId))
    .filter((r): r is Result => r !== null)
    .slice(0, n)
    .reverse();
}

// Round helpers, shared by /api/rounds and the tests.
import type { Match } from './types';

type M = Pick<Match, 'round' | 'kickoff' | 'status'>;

/** Round names in play order (by each round's first kickoff). */
export function roundOrder(matches: M[]): string[] {
  const first = new Map<string, string>();
  for (const m of matches) {
    if (!m.round) continue;
    const cur = first.get(m.round);
    if (!cur || m.kickoff < cur) first.set(m.round, m.kickoff);
  }
  return [...first.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([r]) => r);
}

const AHEAD_MS = 24 * 3600_000;

/** The round to open on: one with a live match; else the latest round with a played
 *  match, unless it is complete and the next round starts within 24 hours; else the first round. */
export function currentRound(matches: M[], rounds = roundOrder(matches), now = Date.now()): string | null {
  const live = matches.find((m) => m.status === 'live');
  if (live) return live.round;
  for (let i = rounds.length - 1; i >= 0; i--) {
    const played = matches.filter((m) => m.round === rounds[i]);
    if (!played.some((m) => m.status === 'post')) continue;
    const next = rounds[i + 1];
    const complete = played.every((m) => m.status === 'post');
    if (next && complete) {
      const starts = Math.min(...matches.filter((m) => m.round === next).map((m) => Date.parse(m.kickoff)));
      if (starts - now < AHEAD_MS) return next;
    }
    return rounds[i];
  }
  return rounds[0] ?? null;
}

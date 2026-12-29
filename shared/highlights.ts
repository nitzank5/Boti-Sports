// Which highlights video belongs to a match: shared by the match screen and the notifier.
import type { Highlight, Match } from './types';

/** Published from kickoff up to this long after (Walla roundups come within hours, IPFL within a day or two). */
const AFTER_KICKOFF_MS = 4 * 86400_000;

/** A video that plays here: YouTube, or a Walla report with its video. */
export const playable = (h: Highlight) => h.source === 'youtube' || !!h.video;

/** The two teams a highlight is about: the first two it names (a Walla roundup names more, its match first). */
const pairOf = (h: Highlight) => h.teams.slice(0, 2);

/**
 * The highlights of this match, best first: the league's own (YouTube), then Walla's video.
 * Only videos we can play; the same two teams, published after kickoff.
 */
export function highlightFor(m: Pick<Match, 'home' | 'away' | 'kickoff'>, items: Highlight[]): Highlight | null {
  const k = Date.parse(m.kickoff);
  const found = items.filter((h) => {
    const [a, b] = pairOf(h);
    const t = Date.parse(h.published);
    return playable(h) && t >= k && t - k <= AFTER_KICKOFF_MS &&
      ((a === m.home.id && b === m.away.id) || (a === m.away.id && b === m.home.id));
  });
  const rank = (h: Highlight) => (h.source === 'youtube' ? 0 : 1);
  return found.sort((x, y) => rank(x) - rank(y) || x.published.localeCompare(y.published))[0] ?? null;
}

// Merging two TV schedules. Telesport is the base: live broadcasts only, and complete for the
// channels it lists. Walla lists replays with no flag, so from Walla we take:
//  - competition names for Telesport's broadcasts (Telesport has none), and
//  - broadcasts on channels Telesport doesn't list at all (ONE 2, Eurosport 2), first airings only.
// A Walla broadcast on a channel Telesport lists, with no Telesport twin, is a replay: dropped.
// (Checked Dec 2026: every unmatched Walla item on shared channels was a replay.)
import type { Broadcast } from '../../shared/types';
import { norm } from '../../shared/teams';

/** Walla's start is often the studio pre-show, up to ~20 min before kickoff. */
const SAME_BROADCAST_MS = 30 * 60_000;

const teamsOf = (b: Broadcast) => b.event.split(/\s+-\s+/).map(norm).filter(Boolean);

/** "בורנמות" ~ "בורנמות'", "האל" ~ "האל סיטי": equal after normalizing, or one starts the other. */
function sameTeam(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length >= 3 && (l.startsWith(`${s} `) || l.endsWith(` ${s}`));
}

export function sameMatch(a: Broadcast, b: Broadcast): boolean {
  const [a1, a2] = teamsOf(a);
  const [b1, b2] = teamsOf(b);
  if (!a1 || !a2 || !b1 || !b2) return false;
  return (sameTeam(a1, b1) && sameTeam(a2, b2)) || (sameTeam(a1, b2) && sameTeam(a2, b1));
}

/** A channel shows one match at a time: same channel and start within 20 minutes is the same
 *  broadcast, however the names are spelled ("איאקס - קאמבור" / "אייאקס - קמבור"). */
const SAME_SLOT_MS = 20 * 60_000;
function sameSlot(a: Broadcast, b: Broadcast): boolean {
  return a.channel.name === b.channel.name && Math.abs(Date.parse(a.start) - Date.parse(b.start)) <= SAME_SLOT_MS;
}

/** Drop replays: per match, keep only airings that start within 30 min of its first airing
 *  (a match can be live on two channels at once). Feed it a window that starts a day early,
 *  so yesterday's live airing exposes today's replays. */
export function firstAirings(items: Broadcast[]): Broadcast[] {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start));
  const firsts: Broadcast[] = [];
  const kept: Broadcast[] = [];
  for (const b of sorted) {
    const first = firsts.find((f) => sameMatch(f, b));
    if (!first) {
      firsts.push(b);
      kept.push(b);
    } else if (Date.parse(b.start) - Date.parse(first.start) <= SAME_BROADCAST_MS) {
      kept.push(b);
    }
  }
  return kept;
}

/** Base schedule plus another (see the top of the file). `names`: any listing, used only to
 *  lend competition names to base broadcasts. `additions`: broadcasts that may be added (already
 *  replay-filtered); only on channels the base doesn't list, and only if not in the base. */
export function mergeSchedules(base: Broadcast[], names: Broadcast[], additions: Broadcast[] = names): Broadcast[] {
  const out = base.map((b) => ({ ...b }));
  const baseChannels = new Set(base.map((b) => b.channel.name));
  const twinOf = (x: Broadcast) =>
    out.find((b) => sameSlot(b, x) || (Math.abs(Date.parse(b.start) - Date.parse(x.start)) <= SAME_BROADCAST_MS && sameMatch(b, x)));
  for (const x of names) {
    const twin = twinOf(x);
    if (twin && !twin.competition && x.competition) {
      twin.competition = x.competition;
      twin.title = `${x.competition}: ${twin.event}`;
    }
  }
  for (const x of additions) {
    if (!baseChannels.has(x.channel.name) && !twinOf(x)) out.push({ ...x });
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

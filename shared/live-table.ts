// The table as it stands right now: the official table, with the matches in play at their
// current score (and any match finished in the last hours that the table does not count yet).
//
// ONE's own table may already count a match in play, at a score minutes old. Goals are never
// deducted, so the score it counted is its goals minus those of the team's finished matches:
// that result is taken out and the current one put in. Points deductions stay as they are.
import type { Match, StandingRow } from './types';

/** Finished this recently: may still be missing from the official table. */
const RECENT_MS = 6 * 3600_000;

type M = Pick<Match, 'id' | 'kickoff' | 'status' | 'minute' | 'home' | 'away'>;

/** A result from one team's view, added to (sign 1) or taken out of (sign -1) its row. */
function apply(row: StandingRow, f: number, a: number, sign: 1 | -1) {
  row.played += sign;
  row.goalsFor += sign * f;
  row.goalsAgainst += sign * a;
  row.goalDifference += sign * (f - a);
  if (f > a) {
    row.wins += sign;
    row.points += sign * 3;
  } else if (f === a) {
    row.draws += sign;
    row.points += sign;
  } else row.losses += sign;
}

const goals = (m: M, teamId: number) => {
  const home = m.home.id === teamId;
  return { f: (home ? m.home.score : m.away.score) ?? 0, a: (home ? m.away.score : m.home.score) ?? 0 };
};

/**
 * Add the matches in play to a group's rows. A team's row is first brought back to before its
 * pending matches (when the table does not count them, as it is; when it counts its one match in
 * play, minus the score it counted). A match is added only when both teams' rows could be, so
 * nothing is counted twice or for one side only. Returns null when no match is in play.
 */
export function liveRows(rows: StandingRow[], matches: M[], now = Date.now()): StandingRow[] | null {
  const inPlay = matches.filter((m) => m.status === 'live' && m.home.score != null && m.away.score != null);
  if (inPlay.length === 0) return null;
  const teams = new Set(rows.map((r) => r.teamId));
  const recent = (m: M) => m.status === 'post' && now - Date.parse(m.kickoff) < RECENT_MS;
  const pending = matches.filter((m) => (inPlay.includes(m) || recent(m)) && teams.has(m.home.id) && teams.has(m.away.id));
  const of = (list: M[], id: number) => list.filter((m) => m.home.id === id || m.away.id === id);
  // Only matches between two teams of this table: a qualifier against an outside team is not counted in it.
  const finished = matches.filter((m) => m.status === 'post' && !pending.includes(m) && teams.has(m.home.id) && teams.has(m.away.id));

  /** The row before its pending matches, or null when the table's figures do not add up. */
  const base = (r: StandingRow): StandingRow | null => {
    const done = of(finished, r.teamId);
    if (r.played === done.length) return { ...r };
    const mine = of(pending, r.teamId);
    if (r.played !== done.length + 1 || mine.length !== 1 || mine[0].status !== 'live') return null;
    let f = r.goalsFor;
    let a = r.goalsAgainst;
    for (const m of done) {
      const g = goals(m, r.teamId);
      f -= g.f;
      a -= g.a;
    }
    if (f < 0 || a < 0) return null;
    const row = { ...r };
    apply(row, f, a, -1);
    return row;
  };
  const bases = new Map(rows.map((r) => [r.teamId, base(r)]));
  const toAdd = pending.filter((m) => bases.get(m.home.id) && bases.get(m.away.id));

  const before: StandingRow[] = rows.map((r) => (of(toAdd, r.teamId).length > 0 ? bases.get(r.teamId)! : { ...r }));
  const out: StandingRow[] = before.map((b) => {
    const row = { ...b };
    for (const m of of(toAdd, row.teamId)) {
      const g = goals(m, row.teamId);
      apply(row, g.f, g.a, 1);
    }
    const playing = of(inPlay, row.teamId)[0];
    if (playing) {
      const g = goals(playing, row.teamId);
      row.live = { goalsFor: g.f, goalsAgainst: g.a, minute: playing.minute };
    }
    return row;
  });

  // Points, goal difference, goals; otherwise the official order. Zones belong to places, not teams.
  const order = (list: StandingRow[]) =>
    [...list].sort((x, y) => y.points - x.points || y.goalDifference - x.goalDifference || y.goalsFor - x.goalsFor || x.position - y.position);
  const placeBefore = new Map(order(before).map((r, i) => [r.teamId, i]));
  const byPlace = [...rows].sort((x, y) => x.position - y.position);
  return order(out).map((r, i) => {
    const place = byPlace[i];
    const move = placeBefore.get(r.teamId)! - i;
    return { ...r, position: place.position, zoneColor: place.zoneColor, zoneName: place.zoneName, ...(move !== 0 && { move }) };
  });
}

// The table as it stands right now: the official table plus the matches in play (and any match
// finished in the last hours that the table does not count yet).
import type { Match, StandingRow } from './types';

/** Finished this recently: may still be missing from the official table. */
const RECENT_MS = 6 * 3600_000;


type M = Pick<Match, 'id' | 'kickoff' | 'status' | 'minute' | 'home' | 'away'>;

/**
 * Add the matches in play to a group's rows. A match is added only when the table counts exactly the
 * finished matches of both teams before it (rows.played), so nothing is counted twice and a table
 * that already counts live matches stays as it is. Returns null when no match is in play.
 */
export function liveRows(rows: StandingRow[], matches: M[], now = Date.now()): StandingRow[] | null {
  const inPlay = matches.filter((m) => m.status === 'live' && m.home.score != null && m.away.score != null);
  if (inPlay.length === 0) return null;
  const teams = new Set(rows.map((r) => r.teamId));
  const recent = (m: M) => m.status === 'post' && now - Date.parse(m.kickoff) < RECENT_MS;
  const pending = matches.filter((m) => (inPlay.includes(m) || recent(m)) && teams.has(m.home.id) && teams.has(m.away.id));
  // Only matches between two teams of this table: a qualifier against an outside team is not counted in it.
  const finishedBefore = (id: number) =>
    matches.filter((m) => m.status === 'post' && !pending.includes(m) && teams.has(m.home.id) && teams.has(m.away.id) && (m.home.id === id || m.away.id === id)).length;
  const played = new Map(rows.map((r) => [r.teamId, r.played]));
  const counts = (id: number) => played.get(id) === finishedBefore(id);
  // A match is added for both teams or for neither.
  const toAdd = pending.filter((m) => counts(m.home.id) && counts(m.away.id));

  const out: StandingRow[] = rows.map((r) => {
    const mine = pending.filter((m) => m.home.id === r.teamId || m.away.id === r.teamId);
    const row: StandingRow = { ...r };
    const playing = mine.find((m) => m.status === 'live');
    if (playing) {
      const home = playing.home.id === r.teamId;
      row.live = { goalsFor: (home ? playing.home.score : playing.away.score)!, goalsAgainst: (home ? playing.away.score : playing.home.score)!, minute: playing.minute };
    }
    for (const m of mine) {
      if (!toAdd.includes(m)) continue;
      const home = m.home.id === r.teamId;
      const f = (home ? m.home.score : m.away.score) ?? 0;
      const a = (home ? m.away.score : m.home.score) ?? 0;
      row.played++;
      row.goalsFor += f;
      row.goalsAgainst += a;
      row.goalDifference += f - a;
      if (f > a) {
        row.wins++;
        row.points += 3;
      } else if (f === a) {
        row.draws++;
        row.points++;
      } else row.losses++;
    }
    return row;
  });

  // Points, goal difference, goals; otherwise the official order. Zones belong to places, not teams.
  const sorted = [...out].sort((x, y) => y.points - x.points || y.goalDifference - x.goalDifference || y.goalsFor - x.goalsFor || x.position - y.position);
  const byPlace = [...rows].sort((x, y) => x.position - y.position);
  return sorted.map((r, i) => {
    const place = byPlace[i];
    const move = r.position - place.position;
    return { ...r, position: place.position, zoneColor: place.zoneColor, zoneName: place.zoneName, ...(move !== 0 && { move }) };
  });
}

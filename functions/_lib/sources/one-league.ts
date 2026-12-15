// SOURCE: ONE league API — fixtures, live score/minute and standings (Hebrew).
//   https://www.one.co.il/api/league/{id}
//   Found in the JS of https://www.one.co.il/Soccer/League/1
// Times are naive Asia/Jerusalem. Unplayed scores are -1.
// If ONE changes its format, only this file needs fixing (see README).
import type { CompKey, LeaderEntry, Match, StandingRow } from '../../../shared/types';
import { fetchJson } from '../http';
import { jerusalemLocalToIso } from '../time';

// Ids from ONE's team pages (leagueId of each match).
export const ONE_LEAGUE_IDS: Record<CompKey, number> = { isr: 1, epl: 5, ucl: 14, uel: 711, uecl: 1103, cup: 699, toto: 667 };

interface RawTeam { id: number; name: string; shortName?: string; logo?: string; score?: number }
interface RawMatch {
  id: number; round: string; date: string; homeTeam: RawTeam; awayTeam: RawTeam;
  isLive: boolean; isStarted: boolean; minute: number; addMinute: number;
}
interface RawRow {
  id: number; position: number; name: string; logo?: string; played: number; wins: number; draws: number;
  losses: number; goalsFor: number; goalsAgainst: number; goalDifference: string | number; points: number;
  zoneColor?: string | null; zoneName?: string | null;
}
interface RawLeague {
  info: { id: string; name: string; season?: string };
  standing?: RawRow[];
  groups?: { name: string; teams: RawRow[] }[];
  zones?: { name: string; color: string }[];
  matches?: Record<string, RawMatch[]>;
  statistics?: { topScorers?: RawLeader[]; topAssists?: RawLeader[] };
}
interface RawLeader { id: number; name: string; image?: string; teamName?: string; teamLogo?: string; count: number }

export interface OneLeague {
  season: string | null;
  matches: Omit<Match, 'channels'>[];
  groups: { name: string; rows: StandingRow[] }[];
  zones: { name: string; color: string }[];
  teams: { id: number; name: string; shortName: string }[];
  scorers: LeaderEntry[];
  assists: LeaderEntry[];
}

/** ONE's own leaderboard for the competition (top 10). Missing or odd data -> empty list. */
function leaders(list: RawLeader[] | undefined): LeaderEntry[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p) => p && p.id && p.name && typeof p.count === 'number' && p.count > 0)
    .map((p) => ({ playerId: p.id, name: clean(p.name), team: clean(p.teamName), teamLogo: p.teamLogo || null, photo: /^https:\/\//.test(p.image ?? '') ? p.image! : null, count: p.count }))
    .sort((a, b) => b.count - a.count);
}

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
// ONE occasionally sends English zone names; Hebrew only in the UI.
const ZONE_HE: Record<string, string> = {
  'Play Offs': 'פלייאוף', Playoffs: 'פלייאוף', Qualified: 'העפילה', Relegation: 'ירידת ליגה',
  'Champions League league stage': 'שלב הליגה של ליגת האלופות', 'Europa League league stage': 'שלב הליגה של הליגה האירופית',
};
const zoneName = (z: string | null | undefined) => (z ? ZONE_HE[z.trim()] ?? z.trim() : null);
/** ONE's short name, kept only when it is actually shorter. */
const shortOf = (t: RawTeam) => {
  const s = clean(t.shortName);
  return s && s.length < clean(t.name).length ? { short: s } : {};
};
const score = (n: number | undefined) => (typeof n === 'number' && n >= 0 ? n : null);

export function parseOneLeague(raw: RawLeague, league: CompKey): OneLeague {
  if (!raw?.info || typeof raw.matches !== 'object') throw new Error('unexpected ONE league format');
  const teams = new Map<number, { id: number; name: string; shortName: string }>();
  const addTeam = (t: RawTeam) =>
    teams.set(t.id, { id: t.id, name: clean(t.name), shortName: clean(t.shortName) || clean(t.name) });

  const matches: OneLeague['matches'] = [];
  for (const list of Object.values(raw.matches ?? {})) {
    for (const m of list) {
      const kickoff = jerusalemLocalToIso(m.date);
      if (!kickoff || !m.homeTeam || !m.awayTeam) continue;
      addTeam(m.homeTeam);
      addTeam(m.awayTeam);
      const hs = score(m.homeTeam.score);
      const as = score(m.awayTeam.score);
      const status: Match['status'] = m.isLive ? 'live' : m.isStarted || (hs !== null && as !== null) ? 'post' : 'pre';
      let minute: string | null = null;
      if (status === 'live' && m.minute > 0) minute = m.addMinute > 0 ? `${m.minute}+${m.addMinute}'` : `${m.minute}'`;
      matches.push({
        id: m.id,
        league,
        round: clean(m.round),
        kickoff,
        status,
        minute,
        home: { id: m.homeTeam.id, name: clean(m.homeTeam.name), ...shortOf(m.homeTeam), logo: m.homeTeam.logo ?? null, score: hs },
        away: { id: m.awayTeam.id, name: clean(m.awayTeam.name), ...shortOf(m.awayTeam), logo: m.awayTeam.logo ?? null, score: as },
      });
    }
  }
  // De-duplicate (a match can be listed under two round keys).
  const unique = [...new Map(matches.map((m) => [m.id, m])).values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff));

  const toRow = (r: RawRow): StandingRow => ({
    position: r.position,
    teamId: r.id,
    name: clean(r.name),
    logo: r.logo ?? null,
    played: r.played,
    wins: r.wins,
    draws: r.draws,
    losses: r.losses,
    goalsFor: r.goalsFor,
    goalsAgainst: r.goalsAgainst,
    goalDifference: Number(String(r.goalDifference).replace('+', '')) || 0,
    points: r.points,
    zoneColor: r.zoneColor ?? null,
    zoneName: zoneName(r.zoneName),
  });
  // Several groups only after the Ligat Ha'Al split (upper/lower playoff). With one group,
  // ONE's group "name" is actually a zone label, so ignore it.
  const groups =
    raw.groups && raw.groups.length > 1
      ? raw.groups.map((g) => ({ name: clean(g.name), rows: g.teams.map(toRow) }))
      : [{ name: '', rows: (raw.standing ?? raw.groups?.[0]?.teams ?? []).map(toRow) }];
  for (const g of groups) for (const r of g.rows) if (!teams.has(r.teamId)) teams.set(r.teamId, { id: r.teamId, name: r.name, shortName: r.name });
  // Legend from the rows themselves (Hebrew names; raw.zones is sometimes English).
  const zones = new Map<string, string>();
  for (const g of groups) for (const r of g.rows) if (r.zoneName && r.zoneColor) zones.set(r.zoneName, r.zoneColor);

  return {
    season: raw.info.season ?? null,
    matches: unique,
    groups,
    zones: [...zones].map(([name, color]) => ({ name, color })),
    teams: [...teams.values()],
    scorers: leaders(raw.statistics?.topScorers),
    assists: leaders(raw.statistics?.topAssists),
  };
}

// ONE's origin can take 15-20s when its CDN copy has expired, hence the long timeout.
export async function fetchOneLeague(league: CompKey, timeoutMs = 20000): Promise<OneLeague> {
  const raw = await fetchJson<RawLeague>(`https://www.one.co.il/api/league/${ONE_LEAGUE_IDS[league]}`, { timeoutMs });
  return parseOneLeague(raw, league);
}

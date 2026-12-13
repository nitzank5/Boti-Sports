// SOURCE: ONE team API — squad, coach and this season's player stats (Hebrew).
//   https://www.one.co.il/api/team/{id}   (id = ONE team id, as in data/teams.json)
//   Found in the page JS of https://www.one.co.il/Soccer/team/10
// Player stats come per competition in `leagueStats`; we show the team's league.
import type { Player, PlayerPosition, TeamMatch } from '../../../shared/types';
import { jerusalemLocalToIso } from '../time';
import { ONE_LEAGUE_IDS } from './one-league';
import { fetchJson } from '../http';

interface RawStats { appearances?: number; goals?: number; assists?: number; yellowCards?: number; redCards?: number }
interface RawPlayer extends RawStats {
  id: number; name: string; number?: number | null; position?: string; age?: number | null;
  nationality?: string | null; image?: string | null; leagueStats?: Record<string, RawStats>;
}
interface RawTeam {
  info: { id: string | number; name: string; logo?: string; leagueId?: number; leagueName?: string; coach?: { name?: string } | null };
  squad?: RawPlayer[];
  recentMatches?: RawTeamMatch[];
  upcomingMatches?: RawTeamMatch[];
}
interface RawSide { id: number; name: string; logo?: string }
interface RawTeamMatch {
  id: number; date: string; leagueId?: number; leagueName?: string; homeTeam: RawSide; awayTeam: RawSide;
  score?: string | null; penaltyScore?: string | null; isLive?: boolean; isStarted?: boolean;
}

export interface OneTeam {
  id: number; name: string; logo: string | null; league: string | null; coach: string | null; squad: Player[];
  recent: TeamMatch[]; upcoming: TeamMatch[];
}

const MAX_MATCHES = 6;
const OUR_LEAGUES = new Set(Object.values(ONE_LEAGUE_IDS));
const cleanName = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "1 - 3" is home - away (checked against the match's goal events). */
function parseScore(s: string | null | undefined): [number | null, number | null] {
  const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(s ?? '');
  return m ? [Number(m[1]), Number(m[2])] : [null, null];
}

export function parseTeamMatches(list: RawTeamMatch[] | undefined): TeamMatch[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((m): TeamMatch[] => {
    const kickoff = jerusalemLocalToIso(m.date ?? '');
    if (!m.id || !kickoff || !m.homeTeam?.id || !m.awayTeam?.id) return [];
    const [hs, as] = m.isStarted ? parseScore(m.score) : [null, null];
    return [{
      id: m.id,
      kickoff,
      competition: cleanName(m.leagueName).replace(/ Winner$/, ''),
      hasPage: m.leagueId != null && OUR_LEAGUES.has(m.leagueId),
      live: !!m.isLive,
      home: { id: m.homeTeam.id, name: cleanName(m.homeTeam.name), logo: m.homeTeam.logo || null, score: hs },
      away: { id: m.awayTeam.id, name: cleanName(m.awayTeam.name), logo: m.awayTeam.logo || null, score: as },
      penalties: m.penaltyScore || null,
    }];
  });
}

const POSITIONS: PlayerPosition[] = ['GK', 'DEF', 'MID', 'ATT'];
const toPosition = (p?: string): PlayerPosition => (POSITIONS.includes(p as PlayerPosition) ? (p as PlayerPosition) : 'OTHER');
const ORDER: PlayerPosition[] = [...POSITIONS, 'OTHER'];

export function parseOneTeam(raw: RawTeam): OneTeam {
  if (!raw?.info?.name || !Array.isArray(raw.squad)) throw new Error('unexpected team JSON (format changed?)');
  const leagueKey = raw.info.leagueId != null ? String(raw.info.leagueId) : null;
  const squad = raw.squad.map((p): Player => {
    const s: RawStats = (leagueKey && p.leagueStats?.[leagueKey]) || p;
    return {
      id: p.id,
      name: p.name,
      number: p.number ?? null,
      position: toPosition(p.position),
      age: p.age ?? null,
      nationality: p.nationality || null,
      image: p.image || null,
      appearances: s.appearances ?? 0,
      goals: s.goals ?? 0,
      assists: s.assists ?? 0,
      yellowCards: s.yellowCards ?? 0,
      redCards: s.redCards ?? 0,
    };
  });
  squad.sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position) || (a.number ?? 999) - (b.number ?? 999));
  return {
    id: Number(raw.info.id),
    name: raw.info.name,
    logo: raw.info.logo || null,
    league: raw.info.leagueName || null,
    coach: raw.info.coach?.name || null,
    squad,
    recent: parseTeamMatches(raw.recentMatches).filter((m) => m.home.score != null || m.live)
      .sort((a, b) => b.kickoff.localeCompare(a.kickoff)).slice(0, MAX_MATCHES),
    upcoming: parseTeamMatches(raw.upcomingMatches).filter((m) => m.home.score == null && !m.live)
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff)).slice(0, MAX_MATCHES),
  };
}

export async function fetchOneTeam(id: number): Promise<OneTeam> {
  return parseOneTeam(await fetchJson<RawTeam>(`https://www.one.co.il/api/team/${id}`, { timeoutMs: 20000 }));
}

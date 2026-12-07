// Hebrew team dictionary (data/teams.json) and matching helpers.
// Team ids are ONE team ids. Generate/refresh the file with `npm run teams`.
import type { Broadcast, Channel, LeagueKey, Match } from '../../shared/types';
import teamsData from '../../data/teams.json';

export interface TeamEntry { id: number; name: string; leagues: LeagueKey[]; aliases: string[] }
const TEAMS = (teamsData as { teams: TeamEntry[] }).teams;

/** Hebrew-aware normalization: drop quotes/gershayim/dots/dashes, collapse spaces. */
export function norm(s: string): string {
  return s
    .replace(/[״”“"׳'`’‘]/g, '')
    .replace(/[.\-–—_()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const aliasIndex = new Map<string, Set<number>>();
for (const t of TEAMS) {
  for (const a of [t.name, ...t.aliases]) {
    const k = norm(a);
    if (!k) continue;
    if (!aliasIndex.has(k)) aliasIndex.set(k, new Set());
    aliasIndex.get(k)!.add(t.id);
  }
}

/** Does a free-text name refer to this team? */
export function nameMatchesTeam(name: string, team: { id: number; name: string }): boolean {
  const n = norm(name);
  if (!n) return false;
  if (aliasIndex.get(n)?.has(team.id)) return true;
  const t = norm(team.name);
  if (n === t) return true;
  // Loose: "מנצ'סטר סיטי" vs "מנצ'סטר סיטי FC", but avoid tiny strings.
  return n.length >= 4 && t.length >= 4 && (n.includes(t) || t.includes(n));
}

// ONE TV competition labels for each league (text before ':').
const COMPETITION: Record<LeagueKey, RegExp> = {
  isr: /^ליגת העל(?: Winner| ווינר)?$/,
  epl: /^ליגה אנגלית$|^פרמייר ליג$/,
  ucl: /^ליגת האלופות$/,
};
export function competitionIsLeague(competition: string, league: LeagueKey): boolean {
  return COMPETITION[league].test(competition.trim());
}

const WINDOW_MS = 15 * 60 * 1000;

/** TV channels for a match: kickoff within ±15 min and team names match. */
export function findChannels(match: Pick<Match, 'kickoff' | 'league' | 'home' | 'away'>, broadcasts: Broadcast[]): Channel[] {
  const ko = Date.parse(match.kickoff);
  const near = broadcasts.filter((b) => Math.abs(Date.parse(b.start) - ko) <= WINDOW_MS);
  const strong: Broadcast[] = [];
  const weak: Broadcast[] = [];
  for (const b of near) {
    const [a, c] = b.event.split(/\s+-\s+/);
    if (!a || !c) continue;
    const hA = nameMatchesTeam(a, match.home), aC = nameMatchesTeam(c, match.away);
    const hC = nameMatchesTeam(c, match.home), aA = nameMatchesTeam(a, match.away);
    if ((hA && aC) || (hC && aA)) strong.push(b);
    else if ((hA || aC || hC || aA) && competitionIsLeague(b.competition, match.league)) weak.push(b);
  }
  const chosen = strong.length > 0 ? strong : weak;
  const seen = new Set<string>();
  return chosen.map((b) => b.channel).filter((ch) => !seen.has(ch.name) && seen.add(ch.name));
}

const LEAGUE_WORDS: Record<LeagueKey, string[]> = {
  isr: ['ליגת העל', 'ליגת ווינר'],
  epl: ['פרמייר ליג', 'פרמיירליג', 'הליגה האנגלית', 'ליגה אנגלית', 'בליגה האנגלית'],
  ucl: ['ליגת האלופות', 'צמפיונס ליג'],
};
const LEAGUE_TERMS: Record<LeagueKey, string[]> = { isr: [], epl: [], ucl: [] };
for (const k of Object.keys(LEAGUE_WORDS) as LeagueKey[]) {
  LEAGUE_TERMS[k] = LEAGUE_WORDS[k].map(norm);
  // UCL news is identified by the competition name only (its clubs also play elsewhere).
  if (k === 'ucl') continue;
  for (const t of TEAMS) {
    if (!t.leagues.includes(k)) continue;
    for (const a of [t.name, ...t.aliases]) {
      const n = norm(a);
      if (n.length >= 4) LEAGUE_TERMS[k].push(n);
    }
  }
}

/** Keyword classifier for sources without per-league feeds. */
export function mentionsLeague(text: string, league: LeagueKey): boolean {
  const n = ` ${norm(text)} `;
  return LEAGUE_TERMS[league].some((term) => n.includes(term));
}

// Team dictionary helpers shared by the API and the frontend.
import type { LeagueKey } from './types';
import teamsData from '../data/teams.json';

export interface TeamEntry { id: number; name: string; leagues: LeagueKey[]; aliases: string[] }
export const TEAMS: TeamEntry[] = (teamsData as { teams: TeamEntry[] }).teams;

/** Hebrew-aware normalization: drop quotes/gershayim/dots/dashes, collapse spaces. */
export function norm(s: string): string {
  return s
    .replace(/[״”“"׳'`’‘]/g, '')
    .replace(/[.\-–—_()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Normalized names (name + aliases) long enough to search for in free text. */
export function searchTerms(team: TeamEntry): string[] {
  return [team.name, ...team.aliases].map(norm).filter((t) => t.length >= 4);
}

/** Does the text mention any of these teams? */
export function mentionsAnyTeam(text: string, teams: TeamEntry[]): boolean {
  const n = ` ${norm(text)} `;
  return teams.some((t) => searchTerms(t).some((term) => n.includes(term)));
}

/** The team a headline is about: the first one it names (on a tie, the longer name wins). */
function firstTeamIn(text: string): TeamEntry | null {
  const n = ` ${norm(text)} `;
  let best: { team: TeamEntry; at: number; len: number } | null = null;
  for (const team of TEAMS) {
    for (const term of searchTerms(team)) {
      const at = n.indexOf(term);
      if (at < 0) continue;
      if (!best || at < best.at || (at === best.at && term.length > best.len)) best = { team, at, len: term.length };
    }
  }
  return best?.team ?? null;
}

/**
 * The main team of an article: the first team named in the title, else in the summary.
 * A Beitar story that mentions Hapoel as the opponent belongs to Beitar, not Hapoel.
 */
export function mainTeam(title: string, summary = ''): TeamEntry | null {
  return firstTeamIn(title) ?? firstTeamIn(summary);
}

/** Teams in one calendar feed (each costs an upstream call when the feed refreshes). */
export const MAX_CALENDAR_TEAMS = 8;

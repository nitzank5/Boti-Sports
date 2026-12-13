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

/** Teams in one calendar feed (each costs an upstream call when the feed refreshes). */
export const MAX_CALENDAR_TEAMS = 8;

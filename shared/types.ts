// Types shared by the Pages Functions (API) and the React frontend.

export type LeagueKey = 'isr' | 'epl' | 'ucl';

export const LEAGUES: Record<LeagueKey, { name: string }> = {
  isr: { name: 'ליגת העל' },
  epl: { name: 'פרמייר ליג' },
  ucl: { name: 'ליגת האלופות' },
};
export const LEAGUE_KEYS: LeagueKey[] = ['isr', 'epl', 'ucl'];

export function isLeagueKey(v: unknown): v is LeagueKey {
  return v === 'isr' || v === 'epl' || v === 'ucl';
}

/**
 * Every competition whose matches the site shows: the 3 leagues (with tables and news) and the
 * other competitions our teams play in (matches, TV and notifications only).
 */
export type CompKey = LeagueKey | 'uel' | 'uecl' | 'cup' | 'toto';
export const COMPS: Record<CompKey, { name: string }> = {
  ...LEAGUES,
  uel: { name: 'הליגה האירופית' },
  uecl: { name: 'הקונפרנס ליג' },
  cup: { name: 'גביע המדינה' },
  toto: { name: 'גביע הטוטו' },
};
/** Display order: Israeli competitions first. */
export const COMP_KEYS: CompKey[] = ['isr', 'cup', 'toto', 'epl', 'ucl', 'uel', 'uecl'];

/** Per-source health. `stale` = live fetch failed, an older copy is shown. */
export interface SourceStatus {
  label: string;
  ok: boolean;
  stale?: boolean;
  error?: string;
  fetchedAt?: string;
}

export interface ApiEnvelope {
  updatedAt: string;
  sources: SourceStatus[];
}

export interface MatchTeam {
  id: number;
  name: string;
  /** ONE's short name ("מנ. סיטי"), only when shorter than name. */
  short?: string;
  logo: string | null;
  score: number | null;
}

export interface Channel {
  name: string;
  logo: string | null;
}

export interface Match {
  id: number;
  league: CompKey;
  round: string;
  kickoff: string; // ISO, UTC
  status: 'pre' | 'live' | 'post';
  minute: string | null; // e.g. "67'" or "90+3'"
  home: MatchTeam;
  away: MatchTeam;
  channels: Channel[]; // empty = "ערוץ לא ידוע"
}

export interface TodayResponse extends ApiEnvelope {
  date: string; // YYYY-MM-DD, Asia/Jerusalem (the day asked for, today by default)
  matches: Match[];
  /** false if the TV schedule could not be loaded: channels are unknown, so don't filter by them. */
  tvAvailable: boolean;
}

/** Not-yet-played matches after today, up to UPCOMING_DAYS ahead. */
export interface UpcomingResponse extends ApiEnvelope {
  matches: Match[];
}

export interface Broadcast {
  id: number;
  title: string; // full ONE title
  competition: string; // text before ':'
  event: string; // text after ':'
  start: string; // ISO, UTC
  day: string; // YYYY-MM-DD, Asia/Jerusalem
  channel: Channel;
  football: boolean;
}

export interface BroadcastsResponse extends ApiEnvelope {
  items: Broadcast[];
}

export interface StandingRow {
  position: number;
  teamId: number;
  name: string;
  logo: string | null;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  zoneColor: string | null;
  zoneName: string | null;
  /** Live table only: places moved because of the matches in play (+2 = up two). */
  move?: number;
  /** Live table only: this team's match in play, its goals first. */
  live?: { goalsFor: number; goalsAgainst: number; minute: string | null };
}

export interface StandingsResponse extends ApiEnvelope {
  league: LeagueKey;
  season: string | null;
  groups: { name: string; rows: StandingRow[] }[];
  zones: { name: string; color: string }[];
  scorers: LeaderEntry[]; // top 10, this competition
  assists: LeaderEntry[];
  /** Matches are in play: the groups' rows include them (see shared/live-table.ts). */
  live?: boolean;
}

/** A player in a league leaderboard (top scorers / assists). */
export interface LeaderEntry {
  playerId: number;
  name: string;
  team: string;
  teamLogo: string | null;
  photo: string | null;
  count: number;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  source: string; // display name, e.g. "ONE"
  leagues: LeagueKey[];
  publishedAt: string; // ISO, UTC
  image: string | null;
}

/** What a story is about, as the AI grouping sees it. */
export type StoryKind = 'match' | 'transfer' | 'club' | 'discipline' | 'opinion' | 'promo' | 'other';

/** Several articles about the same event (from one or more sites), grouped by AI. */
export interface NewsStory {
  id: string;
  label: string; // short Hebrew headline for the story
  importance: number; // 1 (trivia) – 5 (major)
  kind: StoryKind;
  items: string[]; // ids of this response's items in the story
}

export interface NewsResponse extends ApiEnvelope {
  league: LeagueKey | 'all';
  items: NewsItem[];
  /** Missing when grouping is off or failed: then every item stands alone. */
  stories?: NewsStory[];
}

/** Opening paragraphs of one article, for the in-app preview. */
export interface ArticleResponse {
  id: string;
  paragraphs: string[];
}

/** One round ("מחזור") of a league, with the list of all rounds for navigation. */
export interface RoundsResponse extends ApiEnvelope {
  league: LeagueKey;
  rounds: string[]; // play order
  current: string | null; // the round to open on
  round: string | null; // the round in `matches`
  matches: Match[]; // by kickoff
}

export type PlayerPosition = 'GK' | 'DEF' | 'MID' | 'ATT' | 'OTHER';

export interface Player {
  id: number;
  name: string;
  number: number | null;
  position: PlayerPosition;
  age: number | null;
  nationality: string | null;
  image: string | null;
  // This season, in the team's league (all competitions if ONE has no league split).
  appearances: number;
  goals: number;
  assists: number;
  yellowCards: number;
  redCards: number;
}

export interface TeamResponse extends ApiEnvelope {
  id: number;
  name: string;
  logo: string | null;
  league: string | null; // e.g. "ליגת העל Winner"
  coach: string | null;
  squad: Player[]; // GK, DEF, MID, ATT, then by shirt number
  recent: TeamMatch[]; // started, newest first (all competitions)
  upcoming: TeamMatch[]; // not started, soonest first
}

/** One match of a team, any competition (league, cups, Europe). */
export interface TeamMatch {
  id: number;
  kickoff: string; // ISO, UTC
  competition: string;
  /** Has a match page (one of our 3 leagues). */
  hasPage: boolean;
  live: boolean;
  home: { id: number; name: string; logo: string | null; score: number | null };
  away: { id: number; name: string; logo: string | null; score: number | null };
  penalties: string | null; // e.g. "4 - 3", as ONE gives it
}

export interface LineupPlayer {
  id: number;
  name: string;
  number: number | null;
  position: PlayerPosition;
}

export type MatchEventType = 'goal' | 'own_goal' | 'penalty' | 'yellow' | 'red' | 'sub' | 'other';

export interface MatchEvent {
  minute: string; // "45+2'"
  type: MatchEventType;
  team: 'home' | 'away';
  player: string; // the scorer / booked player / player coming OFF
  playerIn: string | null; // substitutions only
}

export type StatKey = 'possession' | 'shots' | 'onTarget' | 'corners' | 'fouls' | 'offsides';
export type MatchStats = Partial<Record<StatKey, { home: number; away: number }>>;

/** One match: score, events and lineups (lineups appear ~30-60 min before kickoff). */
export interface MatchDetailResponse extends ApiEnvelope {
  match: Match; // from the league feed, with the live state from the match itself
  lineups: { home: LineupPlayer[]; away: LineupPlayer[] };
  events: MatchEvent[]; // in match order
  /** Premier League only (ESPN): players who stayed on the bench, English names. */
  bench?: { home: { id: string; name: string; number: number | null }[]; away: { id: string; name: string; number: number | null }[] };
  /** Premier League only (ESPN): team statistics, null before kickoff. */
  stats?: MatchStats | null;
}

/** Days the date strip of the matches screen can show, relative to today. */
export const DAY_RANGE = { back: 3, ahead: 7 } as const;

/** A match highlights video from an official YouTube channel. */
export interface Highlight {
  id: string; // YouTube video id, or "walla:<item id>"
  source: 'youtube' | 'walla';
  league: 'isr' | 'epl' | 'cup';
  title: string; // Hebrew where we can: "מכבי חיפה - מכבי ת\"א 1-0"
  summary?: string;
  published: string; // ISO
  teams: number[]; // team ids found in the title
  /** Walla: the article page (opens there) and its picture. YouTube plays in place. */
  url?: string;
  image?: string | null;
  /** Walla: the highlights video (HLS), played here; null when the article has none. */
  video?: string | null;
}

export interface HighlightsResponse extends ApiEnvelope {
  items: Highlight[]; // newest first, last 10 days
}

/** A past meeting of two teams (ONE ids). */
export interface PastMeeting {
  date: string; // YYYY-MM-DD
  homeId: number;
  awayId: number;
  homeScore: number;
  awayScore: number;
  competition: string | null;
}

/** Before a match: each team's form and their past meetings. */
export interface MatchPreviewResponse extends ApiEnvelope {
  /** The last 5 results in all our competitions, oldest first. */
  form: { home: ('W' | 'D' | 'L')[]; away: ('W' | 'D' | 'L')[] };
  /** The latest meetings, newest first (at most 5). */
  meetings: PastMeeting[];
  /** All the meetings the source knows (Opta), or the shown ones (ESPN): this match's home team's view. */
  record: { homeWins: number; draws: number; awayWins: number; of: number } | null;
}


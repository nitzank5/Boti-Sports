// Shared loaders used by several endpoints (each wraps one source with fallback).
import type { Broadcast, LeagueKey, Match } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { fromSource, type SourceResult } from './cache';
import { fetchOneLeague, type OneLeague } from './sources/one-league';
import { fetchOneTvDay } from './sources/one-tv';
import { fetchOneMatchLive, type LiveState } from './sources/one-match';
import { addDays } from './time';

type Ctx = { waitUntil(p: Promise<unknown>): void };

// One upstream request per league per ~20s per isolate, shared by /today, /upcoming, /standings.
const leagueInFlight = new Map<LeagueKey, { expires: number; promise: Promise<OneLeague> }>();
function sharedLeagueFetch(league: LeagueKey): Promise<OneLeague> {
  const hit = leagueInFlight.get(league);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetchOneLeague(league);
  leagueInFlight.set(league, { expires: Date.now() + 20000, promise });
  promise.catch(() => leagueInFlight.delete(league));
  return promise;
}

export function loadLeague(ctx: Ctx, league: LeagueKey): Promise<SourceResult<OneLeague>> {
  // Answer from the saved copy after 3s if ONE is slow; the fetch finishes in the background.
  // Fixtures and tables barely change, so a copy up to 30 min old needs no notice;
  // during a live match scores matter, so warn after 3 min.
  return fromSource(ctx, `one-league:${league}`, `ONE · ${LEAGUES[league].name}`, () => sharedLeagueFetch(league), {
    softTimeoutMs: 3000,
    freshEnoughMs: (d) => (d.matches.some((m) => m.status === 'live') ? 3 * 60_000 : 30 * 60_000),
  });
}

/** TV schedule for `days` days starting at `fromYmd`. Merged, de-duplicated, sorted. */
export async function loadTv(ctx: Ctx, fromYmd: string, days: number) {
  const ymds = Array.from({ length: days }, (_, i) => addDays(fromYmd, i));
  const results = await Promise.all(ymds.map((d) => fromSource(ctx, `one-tv:${d}`, 'ONE · לוח שידורים', () => fetchOneTvDay(d))));
  const byId = new Map<number, Broadcast>();
  for (const r of results) for (const b of r.data ?? []) byId.set(b.id, b);
  const items = [...byId.values()].sort((a, b) => a.start.localeCompare(b.start));
  const failed = results.filter((r) => !r.status.ok);
  const status = failed.length === 0
    ? results[0].status
    : { label: 'ONE · לוח שידורים', ok: false, stale: failed.every((r) => r.status.stale), error: `${failed.length}/${results.length} ימים נכשלו: ${failed[0].status.error}` };
  return { items, status };
}

// ---- Live correction -------------------------------------------------------
const IN_PLAY_MS = 3.5 * 3600_000; // kickoff to final whistle, with room for delays
const MAX_LIVE_LOOKUPS = 12;
const liveInFlight = new Map<number, { expires: number; promise: Promise<LiveState> }>();

function liveState(id: number): Promise<LiveState> {
  const hit = liveInFlight.get(id);
  if (hit && hit.expires > Date.now()) return hit.promise;
  const promise = fetchOneMatchLive(id);
  liveInFlight.set(id, { expires: Date.now() + 10_000, promise });
  promise.catch(() => liveInFlight.delete(id));
  return promise;
}

/** Overlay the fresh per-match state on matches that may be in play (kicked off in the
 *  last few hours and not yet final in the league feed). On any error the league data stays. */
export async function withFreshLive<T extends Pick<Match, 'id' | 'kickoff' | 'status' | 'minute' | 'home' | 'away'>>(matches: T[]): Promise<T[]> {
  const now = Date.now();
  const inPlay = (m: T) => {
    const t = Date.parse(m.kickoff);
    return m.status !== 'post' && t <= now + 60_000 && now - t < IN_PLAY_MS;
  };
  const ids = matches.filter(inPlay).slice(0, MAX_LIVE_LOOKUPS).map((m) => m.id);
  if (ids.length === 0) return matches;
  const states = new Map<number, LiveState>();
  await Promise.all(ids.map((id) => liveState(id).then((s) => states.set(id, s), () => {})));
  return matches.map((m) => {
    const s = states.get(m.id);
    if (!s) return m;
    return {
      ...m,
      status: s.status,
      minute: s.minute,
      home: { ...m.home, score: s.homeScore },
      away: { ...m.away, score: s.awayScore },
    };
  });
}

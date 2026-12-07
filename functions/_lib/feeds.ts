// Shared loaders used by several endpoints (each wraps one source with fallback).
import type { Broadcast, LeagueKey } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { fromSource, type SourceResult } from './cache';
import { fetchOneLeague, type OneLeague } from './sources/one-league';
import { fetchOneTvDay } from './sources/one-tv';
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

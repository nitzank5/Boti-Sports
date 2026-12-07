// Shared loaders used by several endpoints (each wraps one source with fallback).
import type { Broadcast, LeagueKey } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { fromSource, type SourceResult } from './cache';
import { fetchOneLeague, type OneLeague } from './sources/one-league';
import { fetchOneTvDay } from './sources/one-tv';
import { addDays } from './time';

type Ctx = { waitUntil(p: Promise<unknown>): void };

export function loadLeague(ctx: Ctx, league: LeagueKey): Promise<SourceResult<OneLeague>> {
  return fromSource(ctx, `one-league:${league}`, `ONE · ${LEAGUES[league].name}`, () => fetchOneLeague(league));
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

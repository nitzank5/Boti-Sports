// Shared loaders used by several endpoints (each wraps one source with fallback).
import type { Broadcast, LeagueKey, Match } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { fromSource, type SourceResult } from './cache';
import { fetchOneLeague, type OneLeague } from './sources/one-league';
import { fetchTelesport } from './sources/telesport';
import { dropOldRounds, fetchWallaDay, type WallaBroadcast } from './sources/walla';
import { firstAirings, mergeSchedules } from './tv';
import { fetchOneMatchLive, type LiveState } from './sources/one-match';
import { addDays, jerusalemDate } from './time';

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

// TV schedule = Telesport (base) + Walla (competition names, extra live broadcasts).
// Both pages are large (~500 KB / ~270 KB per day), so one parsed copy serves everyone for
// TV_TTL_S (in memory, plus the Cache API so other isolates share it).
const TV_TTL_S = 900;
const WALLA_DAYS_BACK = 1; // yesterday's live airings expose today's replays
const WALLA_DAYS_AHEAD = 4;
const memos = new Map<string, { expires: number; promise: Promise<unknown> }>();

function sharedCopy<T>(ctx: Ctx, name: string, load: () => Promise<T>): Promise<T> {
  const hit = memos.get(name);
  if (hit && hit.expires > Date.now()) return hit.promise as Promise<T>;
  const key = `https://sport-il.internal/v2/${name}`;
  const promise = (async () => {
    try {
      const cached = await caches.default.match(key);
      if (cached) return (await cached.json()) as T;
    } catch {
      /* Cache API unavailable */
    }
    const items = await load();
    const copy = new Response(JSON.stringify(items), { headers: { 'Cache-Control': `public, max-age=${TV_TTL_S}`, 'Content-Type': 'application/json' } });
    ctx.waitUntil(caches.default.put(key, copy).catch(() => {}));
    return items;
  })();
  memos.set(name, { expires: Date.now() + TV_TTL_S * 1000, promise });
  promise.catch(() => memos.delete(name));
  return promise;
}

/** Walla, yesterday to +4 days, as listed (replays included). Days that fail are skipped;
 *  all failing is an error. */
async function wallaSchedule(): Promise<WallaBroadcast[]> {
  const today = jerusalemDate();
  const days = Array.from({ length: WALLA_DAYS_BACK + WALLA_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i - WALLA_DAYS_BACK));
  const results = await Promise.allSettled(days.map(fetchWallaDay));
  const ok = results.filter((r): r is PromiseFulfilledResult<WallaBroadcast[]> => r.status === 'fulfilled');
  if (ok.length === 0) throw (results[0] as PromiseRejectedResult).reason;
  return ok.flatMap((r) => r.value);
}

/** TV schedule for `days` days starting at `fromYmd`, sorted, with one status per source. */
export async function loadTv(ctx: Ctx, fromYmd: string, days: number) {
  const ymds = new Set(Array.from({ length: days }, (_, i) => addDays(fromYmd, i)));
  const opts = { softTimeoutMs: 3000, freshEnoughMs: () => 6 * 3600_000 }; // schedules rarely change within hours
  const [tele, walla] = await Promise.all([
    fromSource(ctx, 'telesport-tv', 'טלספורט · לוח שידורים', () => sharedCopy(ctx, 'telesport-tv', fetchTelesport), opts),
    fromSource(ctx, 'walla-tv', 'וואלה · לוח שידורים', () => sharedCopy(ctx, 'walla-tv-raw', wallaSchedule), opts),
  ]);
  // Every Walla listing may lend a competition name; only first airings of the current round may be added.
  const all = walla.data ?? [];
  const merged = mergeSchedules(tele.data ?? [], all, firstAirings(dropOldRounds(all)));
  return { items: merged.filter((b) => ymds.has(b.day)), sources: [tele.status, walla.status] };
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

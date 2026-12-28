// GET /api/match?id=481379 — one match: score, events, lineups.
// Only matches of the 3 leagues (looked up in the league feeds, which also give the team ids).
import type { Match, MatchDetailResponse } from '../../shared/types';
import { COMP_KEYS } from '../../shared/types';
import { cachedResponse, fromSource } from '../_lib/cache';
import { loadLeague } from '../_lib/feeds';
import { fetchOneMatch } from '../_lib/sources/one-match';
import { fetchEspnEventId, fetchEspnMatch } from '../_lib/sources/espn-match';

export const onRequestGet: PagesFunction = async (ctx) => {
  const id = Number(new URL(ctx.request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return Response.json({ error: 'bad id' }, { status: 400 });

  const leagues = await Promise.all(COMP_KEYS.map((l) => loadLeague(ctx, l)));
  let base: Omit<Match, 'channels'> | undefined;
  for (const r of leagues) base ??= r.data?.matches.find((m) => m.id === id);
  if (!base) return Response.json({ error: 'unknown match' }, { status: 404 });
  const found = base;

  // Premier League: bench and statistics from ESPN, from the time lineups come out (about an hour before).
  const loadEspn = async () => {
    if (found.league !== 'epl' || Date.now() < Date.parse(found.kickoff) - 90 * 60_000) return null;
    const ev = await fromSource(ctx, `espn-event:${id}`, 'ESPN', () => fetchEspnEventId(found.kickoff, found.home.id, found.away.id), {
      softTimeoutMs: 3000,
      freshEnoughMs: () => Infinity,
    });
    if (!ev.data) return null;
    const eventId = ev.data;
    return fromSource(ctx, `espn-match:${eventId}`, 'ESPN · משחק', () => fetchEspnMatch(eventId), {
      softTimeoutMs: 3000,
      freshEnoughMs: () => 2 * 60_000,
    });
  };

  // 30s: short enough for a live match, and ONE caches this for 10s anyway.
  return cachedResponse(ctx, ctx.request, 30, async (): Promise<MatchDetailResponse> => {
    const [res, espn] = await Promise.all([
      fromSource(ctx, `one-match:${id}`, 'ONE · משחק', () => fetchOneMatch(id), {
        softTimeoutMs: 3000,
        // A finished match never changes; during play a copy over 2 minutes old is worth a notice.
        freshEnoughMs: (d) => (d.live.status === 'post' ? Infinity : 2 * 60_000),
      }),
      loadEspn(),
    ]);
    const d = res.data;
    const match: Match = { ...found, channels: [] };
    if (d) {
      match.status = d.live.status;
      match.minute = d.live.minute;
      match.home = { ...match.home, score: d.live.homeScore };
      match.away = { ...match.away, score: d.live.awayScore };
    }
    return {
      match,
      lineups: d?.lineups ?? { home: [], away: [] },
      events: d?.events ?? [],
      ...(espn?.data && { bench: espn.data.bench, stats: espn.data.stats }),
      updatedAt: new Date().toISOString(),
      sources: espn ? [res.status, espn.status] : [res.status],
    };
  });
};

// GET /api/calendar.ics?teams=3,22 — a calendar feed of these teams' matches (all competitions),
// for "subscribe to calendar" in iPhone / Google / Outlook. Recent results stay in with the score.
// Only known team ids, at most MAX_TEAMS, so a feed costs a bounded number of upstream calls.
import type { TeamMatch } from '../../shared/types';
import { TEAMS } from '../../shared/teams';
import { fromSource } from '../_lib/cache';
import { buildIcs, parseTeamIds } from '../_lib/ics';
import { fetchOneTeam } from '../_lib/sources/one-team';


export const onRequestGet: PagesFunction = async (ctx) => {
  const url = new URL(ctx.request.url);
  const ids = parseTeamIds(url.searchParams.get('teams'));
  if (ids.length === 0) return new Response('no known teams', { status: 404 });

  // Canonical key, so "22,3" and "3,22" share one cached copy.
  const cacheKey = new Request(`${url.origin}/api/calendar.ics?teams=${ids.join(',')}`);
  const hit = await caches.default.match(cacheKey);
  if (hit) return hit;

  const results = await Promise.all(
    ids.map((id) =>
      // Same saved-copy key as /api/team, so either endpoint refreshes the other's fallback.
      fromSource(ctx, `one-team:${id}`, 'ONE · סגל', () => fetchOneTeam(id), { softTimeoutMs: 4000, freshEnoughMs: () => 24 * 3600_000 }),
    ),
  );
  const byId = new Map<number, TeamMatch>();
  for (const r of results) for (const m of [...(r.data?.recent ?? []), ...(r.data?.upcoming ?? [])]) byId.set(m.id, m);
  const matches = [...byId.values()].sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  if (matches.length === 0 && results.every((r) => !r.data)) return new Response('source unavailable', { status: 502 });

  const names = ids.map((id) => TEAMS.find((t) => t.id === id)!.name);
  const body = buildIcs(matches, {
    name: names.length <= 2 ? `משחקי ${names.join(' ו')}` : 'המשחקים של הקבוצות שלי',
    siteUrl: url.origin,
  });
  const res = new Response(body, {
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'inline; filename="boti-sports.ics"',
      'cache-control': 'public, max-age=1800',
    },
  });
  if (results.every((r) => r.status.ok)) ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
  return res;
};

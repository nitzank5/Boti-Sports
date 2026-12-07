// GET /api/team?id=10 — squad, coach and this season's player stats.
// Only teams in data/teams.json (the 3 leagues), so the endpoint can't be used as an open proxy.
import type { TeamResponse } from '../../shared/types';
import { TEAMS } from '../../shared/teams';
import { cachedResponse, fromSource } from '../_lib/cache';
import { fetchOneTeam } from '../_lib/sources/one-team';

const KNOWN = new Set(TEAMS.map((t) => t.id));

export const onRequestGet: PagesFunction = (ctx) => {
  const id = Number(new URL(ctx.request.url).searchParams.get('id'));
  if (!KNOWN.has(id)) return Response.json({ error: 'unknown team' }, { status: 404 });
  // Squads change rarely: an hour at the edge, and a saved copy up to a day old needs no notice.
  return cachedResponse(ctx, ctx.request, 3600, async (): Promise<TeamResponse> => {
    const res = await fromSource(ctx, `one-team:${id}`, 'ONE · סגל', () => fetchOneTeam(id), {
      softTimeoutMs: 3000,
      freshEnoughMs: () => 24 * 3600_000,
    });
    const t = res.data;
    const entry = TEAMS.find((x) => x.id === id)!;
    return {
      id,
      name: t?.name ?? entry.name,
      logo: t?.logo ?? null,
      league: t?.league ?? null,
      coach: t?.coach ?? null,
      squad: t?.squad ?? [],
      updatedAt: new Date().toISOString(),
      sources: [res.status],
    };
  });
};

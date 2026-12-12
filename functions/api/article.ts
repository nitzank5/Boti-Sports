// GET /api/article?id=sport1:123 — the opening paragraphs of an article, for the in-app preview.
// Only Sport1 offers the text through its API; the other sources show their feed summary.
// Only numeric Sport1 ids, so the endpoint can't be used as an open proxy.
import type { ArticleResponse } from '../../shared/types';
import { fetchSport1Opening } from '../_lib/sources/sport1';

export const onRequestGet: PagesFunction = async (ctx) => {
  const id = new URL(ctx.request.url).searchParams.get('id') ?? '';
  const m = /^sport1:(\d{1,10})$/.exec(id);
  if (!m) return Response.json({ error: 'unsupported article' }, { status: 404 });

  const cache = caches.default;
  const hit = await cache.match(ctx.request);
  if (hit) return hit;
  let paragraphs: string[];
  try {
    paragraphs = await fetchSport1Opening(Number(m[1]));
  } catch {
    return Response.json({ error: 'source unavailable' }, { status: 502 });
  }
  const res = Response.json({ id, paragraphs } satisfies ArticleResponse, {
    headers: { 'cache-control': 'public, max-age=600, s-maxage=3600' },
  });
  ctx.waitUntil(cache.put(ctx.request, res.clone()));
  return res;
};

// Two cache layers:
//  1. cachedResponse(): caches a whole API response for `ttl` seconds (Cloudflare Cache API).
//  2. fromSource(): runs a source loader; on success saves a "last good" copy (2 days),
//     on failure returns that copy marked stale. A dead site never empties the page.
// An in-memory map backs both, for environments where the Cache API is a no-op.
import type { SourceStatus } from '../../shared/types';

const LAST_GOOD_TTL = 2 * 24 * 3600;
const memory = new Map<string, { expires: number; body: string }>();

function cacheKey(key: string) {
  return new Request(`https://sport-il.internal/${encodeURIComponent(key)}`);
}

async function getCached(key: string): Promise<string | null> {
  const mem = memory.get(key);
  if (mem && mem.expires > Date.now()) return mem.body;
  try {
    const hit = await caches.default.match(cacheKey(key));
    if (hit) return await hit.text();
  } catch {
    /* Cache API unavailable */
  }
  return null;
}

async function putCached(key: string, body: string, ttl: number): Promise<void> {
  memory.set(key, { expires: Date.now() + ttl * 1000, body });
  if (memory.size > 200) memory.delete(memory.keys().next().value!);
  try {
    await caches.default.put(
      cacheKey(key),
      new Response(body, { headers: { 'Cache-Control': `public, max-age=${ttl}`, 'Content-Type': 'application/json' } }),
    );
  } catch {
    /* Cache API unavailable */
  }
}

type Ctx = { waitUntil(p: Promise<unknown>): void };

export interface SourceResult<T> {
  data: T | null;
  status: SourceStatus;
}

export async function fromSource<T>(ctx: Ctx, key: string, label: string, load: () => Promise<T>): Promise<SourceResult<T>> {
  try {
    const data = await load();
    const fetchedAt = new Date().toISOString();
    ctx.waitUntil(putCached(`lastgood:${key}`, JSON.stringify({ data, fetchedAt }), LAST_GOOD_TTL));
    return { data, status: { label, ok: true, fetchedAt } };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`source ${key} failed: ${error}`);
    const saved = await getCached(`lastgood:${key}`);
    if (saved) {
      const { data, fetchedAt } = JSON.parse(saved) as { data: T; fetchedAt: string };
      return { data, status: { label, ok: false, stale: true, error, fetchedAt } };
    }
    return { data: null, status: { label, ok: false, error } };
  }
}

export async function cachedResponse(
  ctx: Ctx,
  request: Request,
  ttl: number,
  build: () => Promise<unknown>,
): Promise<Response> {
  const url = new URL(request.url);
  const key = `resp:${url.pathname}?${[...url.searchParams].sort().map(([k, v]) => `${k}=${v}`).join('&')}`;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': `public, max-age=${Math.min(ttl, 30)}`,
  };
  const hit = url.searchParams.has('nocache') ? null : await getCached(key);
  if (hit) return new Response(hit, { headers: { ...headers, 'X-Cache': 'HIT' } });
  try {
    const body = JSON.stringify(await build());
    ctx.waitUntil(putCached(key, body, ttl));
    return new Response(body, { headers: { ...headers, 'X-Cache': 'MISS' } });
  } catch (e) {
    // Should not happen (sources fail softly), but never crash the endpoint.
    console.error('endpoint failed', e);
    return new Response(JSON.stringify({ error: 'internal', updatedAt: new Date().toISOString(), sources: [] }), {
      status: 500,
      headers,
    });
  }
}

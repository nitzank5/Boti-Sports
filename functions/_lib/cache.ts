// Two cache layers:
//  1. cachedResponse(): caches a whole API response for `ttl` seconds (Cloudflare Cache API).
//  2. fromSource(): runs a source loader; on success saves a "last good" copy (2 days),
//     on failure returns that copy marked stale. A dead site never empties the page.
// An in-memory map backs both, for environments where the Cache API is a no-op.
import type { SourceStatus } from '../../shared/types';

const LAST_GOOD_TTL = 2 * 24 * 3600;
const memory = new Map<string, { expires: number; body: string }>();

// Bump when a cached shape or source changes, so new code never reads copies saved by old code
// (preview and production deployments share the Cache API).
const CACHE_VERSION = 'v3';

function cacheKey(key: string) {
  return new Request(`https://sport-il.internal/${CACHE_VERSION}/${encodeURIComponent(key)}`);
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

export interface SourceOptions<T = unknown> {
  /** If the source is slower than this and a saved copy exists, answer with the copy now;
   *  the slow fetch keeps running in the background and refreshes the copy. */
  softTimeoutMs?: number;
  /** How old a saved copy may be before a "stale" notice is shown. Default 5 min. */
  freshEnoughMs?: (data: T) => number;
}

/** A saved copy younger than this is shown without a "stale" notice. */
const FRESH_ENOUGH_MS = 5 * 60 * 1000;

export async function fromSource<T>(
  ctx: Ctx,
  key: string,
  label: string,
  load: () => Promise<T>,
  opts: SourceOptions<T> = {},
): Promise<SourceResult<T>> {
  const started = load().then((data) => {
    const fetchedAt = new Date().toISOString();
    return { data, fetchedAt, save: putCached(`lastgood:${key}`, JSON.stringify({ data, fetchedAt }), LAST_GOOD_TTL) };
  });
  // Saving must finish even if we answer early.
  ctx.waitUntil(started.then((r) => r.save).catch(() => {}));

  const fromSaved = async (error: string): Promise<SourceResult<T>> => {
    const saved = await getCached(`lastgood:${key}`);
    if (!saved) return { data: null, status: { label, ok: false, error } };
    const { data, fetchedAt } = JSON.parse(saved) as { data: T; fetchedAt: string };
    const limit = opts.freshEnoughMs ? opts.freshEnoughMs(data) : FRESH_ENOUGH_MS;
    const fresh = Date.now() - Date.parse(fetchedAt) < limit;
    return { data, status: fresh ? { label, ok: true, fetchedAt } : { label, ok: false, stale: true, error, fetchedAt } };
  };

  if (opts.softTimeoutMs) {
    const SLOW = Symbol('slow');
    const first = await Promise.race([
      started.catch(() => SLOW),
      new Promise<typeof SLOW>((r) => setTimeout(() => r(SLOW), opts.softTimeoutMs)),
    ]);
    if (first === SLOW) {
      const saved = await getCached(`lastgood:${key}`);
      if (saved) return fromSaved('slow');
    }
  }

  try {
    const r = await started;
    return { data: r.data, status: { label, ok: true, fetchedAt: r.fetchedAt } };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`source ${key} failed: ${error}`);
    return fromSaved(error);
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
    const result = await build();
    const body = JSON.stringify(result);
    // A degraded answer (a source failed or is stale) is cached briefly, so it clears up fast.
    const degraded = (result as { sources?: SourceStatus[] })?.sources?.some((s) => !s.ok);
    ctx.waitUntil(putCached(key, body, degraded ? Math.min(ttl, 30) : ttl));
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

// GET /api/highlights — match highlights, last 10 days: videos from the league's YouTube channel
// and from Walla Sports match reports, both played in place.
// The sources show only their latest items, so what we see is kept in D1 (shared by preview
// and production) for when a busy weekend pushes a match out of the list.
import type { Highlight, HighlightsResponse } from '../../shared/types';
import { cachedResponse, fromSource } from '../_lib/cache';
import { fetchWallaList, fetchWallaMedia } from '../_lib/sources/walla-highlights';
import { fetchHighlights } from '../_lib/sources/youtube-highlights';

interface Env { DB?: D1Database }
const KEEP_MS = 10 * 86400_000;
const NEW_PAGES_PER_CALL = 6; // Walla picture and video come from the article page: a few pages per call

export const onRequestGet: PagesFunction<Env> = (ctx) =>
  cachedResponse(ctx, ctx.request, 900, async (): Promise<HighlightsResponse> => {
    // Highlights are not urgent: a saved copy up to 6 hours old is fine when a source is slow.
    const opts = { softTimeoutMs: 5000, freshEnoughMs: () => 6 * 3600_000 };
    const [isr, walla] = await Promise.all([
      fromSource(ctx, 'yt-highlights:isr', 'יוטיוב · ליגת העל', fetchHighlights, opts),
      fromSource(ctx, 'walla-highlights', 'וואלה · תקצירים', fetchWallaList, opts),
    ]);
    const fresh = [...(isr.data ?? []), ...(walla.data ?? [])];
    let items = fresh;
    const db = ctx.env.DB;
    if (db) {
      try {
        await db.exec('CREATE TABLE IF NOT EXISTS highlights (id TEXT PRIMARY KEY, data TEXT NOT NULL, published TEXT NOT NULL)');
        const known = new Map(
          (await db.prepare('SELECT id, data FROM highlights').all<{ id: string; data: string }>()).results.map((r) => [r.id, JSON.parse(r.data) as Highlight]),
        );
        // Walla picture and video: keep what we have, read a few new article pages.
        const need = fresh.filter((h) => h.source === 'walla' && known.get(h.id)?.video === undefined).slice(0, NEW_PAGES_PER_CALL);
        const media = await Promise.all(need.map((h) => fetchWallaMedia(h.url!)));
        need.forEach((h, i) => {
          if (media[i]) Object.assign(h, media[i]); // a failed page is tried again next time
        });
        for (const h of fresh) {
          const k = known.get(h.id);
          if (h.source !== 'walla' || !k) continue;
          h.image ??= k.image ?? null;
          if (h.video === undefined && k.video !== undefined) h.video = k.video;
        }

        const cutoff = new Date(Date.now() - KEEP_MS).toISOString();
        await db.batch([
          ...fresh.map((h) => db.prepare('INSERT OR REPLACE INTO highlights (id, data, published) VALUES (?, ?, ?)').bind(h.id, JSON.stringify(h), h.published)),
          db.prepare('DELETE FROM highlights WHERE published < ?').bind(cutoff),
        ]);
        const rows = await db.prepare('SELECT data FROM highlights ORDER BY published DESC').all<{ data: string }>();
        items = rows.results.map((r) => JSON.parse(r.data) as Highlight);
      } catch (e) {
        console.error('highlights D1', e);
      }
    }
    // Rows saved before sources were marked, and Sky videos (blocked in Israel), saved on the first day.
    items = items.filter((h) => h.source && !(h.source === 'youtube' && h.league === 'epl'));
    items.sort((a, b) => b.published.localeCompare(a.published));
    return { items, updatedAt: new Date().toISOString(), sources: [isr.status, walla.status] };
  });

// GET /api/highlights — match highlights, last 10 days: videos from official YouTube channels
// (played in place) and Walla Sports match reports with video (opened there).
// The sources show only their latest items, so what we see is kept in D1 (shared by preview
// and production) for when a busy weekend pushes a match out of the list.
import type { Highlight, HighlightsResponse } from '../../shared/types';
import { cachedResponse, fromSource } from '../_lib/cache';
import { fetchWallaImage, fetchWallaList } from '../_lib/sources/walla-highlights';
import { fetchHighlights } from '../_lib/sources/youtube-highlights';

interface Env { DB?: D1Database }
const KEEP_MS = 10 * 86400_000;
const NEW_IMAGES_PER_CALL = 6; // Walla pictures come from the article page: a few pages per call

export const onRequestGet: PagesFunction<Env> = (ctx) =>
  cachedResponse(ctx, ctx.request, 900, async (): Promise<HighlightsResponse> => {
    const [isr, epl, walla] = await Promise.all([
      fromSource(ctx, 'yt-highlights:isr', 'יוטיוב · ליגת העל', () => fetchHighlights('isr'), { softTimeoutMs: 4000 }),
      fromSource(ctx, 'yt-highlights:epl', 'יוטיוב · פרמייר ליג', () => fetchHighlights('epl'), { softTimeoutMs: 4000 }),
      fromSource(ctx, 'walla-highlights', 'וואלה · תקצירים', fetchWallaList, { softTimeoutMs: 5000 }),
    ]);
    const fresh = [...(isr.data ?? []), ...(epl.data ?? []), ...(walla.data ?? [])];
    let items = fresh;
    const db = ctx.env.DB;
    if (db) {
      try {
        await db.exec('CREATE TABLE IF NOT EXISTS highlights (id TEXT PRIMARY KEY, data TEXT NOT NULL, published TEXT NOT NULL)');
        const known = new Map(
          (await db.prepare('SELECT id, data FROM highlights').all<{ id: string; data: string }>()).results.map((r) => [r.id, JSON.parse(r.data) as Highlight]),
        );
        // Walla pictures: keep the one we have, fetch a few new ones.
        const need = fresh.filter((h) => h.source === 'walla' && !known.get(h.id)?.image).slice(0, NEW_IMAGES_PER_CALL);
        const images = await Promise.all(need.map((h) => fetchWallaImage(h.url!)));
        need.forEach((h, i) => (h.image = images[i]));
        for (const h of fresh) if (h.source === 'walla' && h.image === undefined) h.image = known.get(h.id)?.image ?? null;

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
    items = items.filter((h) => h.source); // rows saved before sources were marked
    items.sort((a, b) => b.published.localeCompare(a.published));
    return { items, updatedAt: new Date().toISOString(), sources: [isr.status, epl.status, walla.status] };
  });

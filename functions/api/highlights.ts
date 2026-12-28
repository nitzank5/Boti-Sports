// GET /api/highlights — match highlights videos (official YouTube channels), last 10 days.
// A feed holds only the channel's last 15 videos, so what we see is kept in D1 (shared by
// preview and production) for when a busy weekend pushes a match out of the feed.
import type { Highlight, HighlightsResponse } from '../../shared/types';
import { cachedResponse, fromSource } from '../_lib/cache';
import { fetchHighlights } from '../_lib/sources/youtube-highlights';

interface Env { DB?: D1Database }
const KEEP_MS = 10 * 86400_000;

export const onRequestGet: PagesFunction<Env> = (ctx) =>
  cachedResponse(ctx, ctx.request, 900, async (): Promise<HighlightsResponse> => {
    const [isr, epl] = await Promise.all([
      fromSource(ctx, 'yt-highlights:isr', 'יוטיוב · ליגת העל', () => fetchHighlights('isr'), { softTimeoutMs: 4000 }),
      fromSource(ctx, 'yt-highlights:epl', 'יוטיוב · פרמייר ליג', () => fetchHighlights('epl'), { softTimeoutMs: 4000 }),
    ]);
    const fresh = [...(isr.data ?? []), ...(epl.data ?? [])];
    let items = fresh;
    const db = ctx.env.DB;
    if (db) {
      try {
        await db.exec('CREATE TABLE IF NOT EXISTS highlights (id TEXT PRIMARY KEY, data TEXT NOT NULL, published TEXT NOT NULL)');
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
    items.sort((a, b) => b.published.localeCompare(a.published));
    return { items, updatedAt: new Date().toISOString(), sources: [isr.status, epl.status] };
  });

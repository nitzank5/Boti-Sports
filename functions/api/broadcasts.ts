// GET /api/broadcasts — sports TV schedule for the next 7 days (ONE has ~5 days of data).
import type { BroadcastsResponse } from '../../shared/types';
import { cachedResponse } from '../_lib/cache';
import { loadTv } from '../_lib/feeds';
import { jerusalemDate } from '../_lib/time';

export const onRequestGet: PagesFunction = (ctx) =>
  cachedResponse(ctx, ctx.request, 3600, async (): Promise<BroadcastsResponse> => {
    const today = jerusalemDate();
    const tv = await loadTv(ctx, today, 7);
    return {
      updatedAt: new Date().toISOString(),
      items: tv.items.filter((b) => b.day >= today),
      sources: [tv.status],
    };
  });

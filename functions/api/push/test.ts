// POST /api/push/test — send a test notification to this device now. Body: { endpoint }.
// Only to a subscription saved by the same device (X-User-Id), at most once every 20 seconds.
import { isUserId } from '../../../shared/prefs';
import { getDb, json, noDb, type Env } from '../../_lib/db';
import { removeSub, sendPush, vapidKeys, VAPID_SUBJECT } from '../../_lib/webpush';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const userId = request.headers.get('x-user-id');
  if (!isUserId(userId)) return json({ error: 'bad user id' }, 400);
  const db = await getDb(env);
  if (!db) return noDb();
  let endpoint: unknown;
  try {
    endpoint = ((await request.json()) as { endpoint?: unknown }).endpoint;
  } catch {
    return json({ error: 'bad body' }, 400);
  }
  if (typeof endpoint !== 'string') return json({ error: 'bad endpoint' }, 400);
  const keys = await vapidKeys(db);
  const sub = await db
    .prepare('SELECT endpoint, p256dh, auth FROM push_subs WHERE endpoint = ? AND user_id = ?')
    .bind(endpoint, userId)
    .first<{ endpoint: string; p256dh: string; auth: string }>();
  if (!sub) return json({ error: 'not subscribed' }, 404);

  const key = `test:${userId}`;
  const last = await db.prepare('SELECT at FROM push_sent WHERE key = ?').bind(key).first<{ at: number }>();
  if (last && Date.now() - last.at < 20_000) return json({ error: 'too soon' }, 429);
  await db.prepare('INSERT OR REPLACE INTO push_sent (key, at) VALUES (?, ?)').bind(key, Date.now()).run();

  const result = await sendPush(sub, { title: 'Nitzo Sports', body: 'ההתראות עובדות ✓', tag: 'test', url: '/#today' }, keys, VAPID_SUBJECT, 60);
  if (result === 'gone') await removeSub(db, endpoint);
  return json({ result }, result === 'ok' ? 200 : 502);
};

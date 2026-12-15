// GET    /api/push  — VAPID public key, and when the notifier Worker last ran.
// POST   /api/push  — save this device's subscription and options. Body: { subscription, opts }.
// DELETE /api/push  — stop notifications on this device. Body: { endpoint }.
// The device is the X-User-Id header (as /api/me); its favorite teams come from its saved preferences.
import type { PushInfo } from '../../../shared/push';
import { isSubscription, sanitizePushOpts } from '../../../shared/push';
import { isUserId } from '../../../shared/prefs';
import { getDb, json, noDb, type Env } from '../../_lib/db';
import { pushSchema, removeSub, vapidKeys } from '../../_lib/webpush';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const db = await getDb(env);
  if (!db) return noDb();
  const keys = await vapidKeys(db);
  const run = await db.prepare("SELECT v FROM push_meta WHERE k = 'last_run'").first<{ v: string }>();
  const info: PushInfo = { publicKey: keys.publicKey, notifierLastRun: run ? Number(run.v) : null };
  return json(info);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const userId = request.headers.get('x-user-id');
  if (!isUserId(userId)) return json({ error: 'bad user id' }, 400);
  const db = await getDb(env);
  if (!db) return noDb();
  let body: { subscription?: unknown; opts?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad body' }, 400);
  }
  if (!isSubscription(body.subscription)) return json({ error: 'bad subscription' }, 400);
  const s = body.subscription;
  const opts = sanitizePushOpts(body.opts);
  await pushSchema(db);
  const now = Date.now();
  await db
    .prepare(
      'INSERT INTO push_subs (endpoint, user_id, p256dh, auth, opts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, opts = excluded.opts, updated_at = excluded.updated_at',
    )
    .bind(s.endpoint, userId, s.keys.p256dh, s.keys.auth, JSON.stringify(opts), now, now)
    .run();
  return json({ ok: true, opts });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const db = await getDb(env);
  if (!db) return noDb();
  let endpoint: unknown;
  try {
    endpoint = ((await request.json()) as { endpoint?: unknown }).endpoint;
  } catch {
    return json({ error: 'bad body' }, 400);
  }
  if (typeof endpoint !== 'string') return json({ error: 'bad endpoint' }, 400);
  await pushSchema(db);
  await removeSub(db, endpoint);
  return json({ ok: true });
};

// GET /api/me  — this device's saved preferences and sync code (creates the user on first call).
// PUT /api/me  — save preferences. Body: Prefs. The user is the X-User-Id header (random UUID
// made by the browser). Preferences are not sensitive, so no password: knowing the id is enough.
import type { MeResponse, Prefs } from '../../shared/prefs';
import { isUserId, newSyncCode, sanitizePrefs } from '../../shared/prefs';
import { getDb, json, noDb, type Env } from '../_lib/db';

interface Row { id: string; sync_code: string; prefs: string | null }

async function findOrCreate(db: D1Database, id: string): Promise<Row> {
  const row = await db.prepare('SELECT id, sync_code, prefs FROM users WHERE id = ?').bind(id).first<Row>();
  if (row) return row;
  const now = Date.now();
  for (let i = 0; i < 5; i++) {
    const code = newSyncCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    const r = await db
      .prepare('INSERT OR IGNORE INTO users (id, sync_code, prefs, created_at, updated_at) VALUES (?, ?, NULL, ?, ?)')
      .bind(id, code, now, now)
      .run();
    if (r.meta.changes === 1) return { id, sync_code: code, prefs: null };
    const again = await db.prepare('SELECT id, sync_code, prefs FROM users WHERE id = ?').bind(id).first<Row>();
    if (again) return again; // created by a parallel request
  }
  throw new Error('could not allocate a sync code');
}

const toResponse = (r: Row): MeResponse => ({
  userId: r.id,
  syncCode: r.sync_code,
  prefs: r.prefs ? sanitizePrefs(JSON.parse(r.prefs)) : null,
});

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const id = request.headers.get('x-user-id');
  if (!isUserId(id)) return json({ error: 'bad user id' }, 400);
  const db = await getDb(env);
  if (!db) return noDb();
  return json(toResponse(await findOrCreate(db, id)));
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const id = request.headers.get('x-user-id');
  if (!isUserId(id)) return json({ error: 'bad user id' }, 400);
  const db = await getDb(env);
  if (!db) return noDb();
  let prefs: Prefs;
  try {
    prefs = sanitizePrefs(await request.json());
  } catch {
    return json({ error: 'bad body' }, 400);
  }
  const row = await findOrCreate(db, id);
  const current = row.prefs ? sanitizePrefs(JSON.parse(row.prefs)) : null;
  // An older copy (e.g. a device that was offline) never overwrites a newer one.
  if (!current || prefs.updatedAt >= current.updatedAt) {
    await db.prepare('UPDATE users SET prefs = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(prefs), Date.now(), id).run();
    row.prefs = JSON.stringify(prefs);
  }
  return json(toResponse(row));
};

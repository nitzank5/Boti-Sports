// POST /api/sync  Body: {"code":"K7PQ-3XMA"}
// Returns that user's id and preferences; the device then uses that id from now on,
// so both devices share one set of preferences.
import { formatSyncCode, isSyncCode, normalizeSyncCode, sanitizePrefs, type MeResponse } from '../../shared/prefs';
import { getDb, json, noDb, type Env } from '../_lib/db';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const db = await getDb(env);
  if (!db) return noDb();
  let code = '';
  try {
    code = normalizeSyncCode(String(((await request.json()) as { code?: unknown }).code ?? ''));
  } catch {
    /* handled below */
  }
  if (!isSyncCode(code)) return json({ error: 'קוד לא תקין' }, 400);
  const row = await db
    .prepare('SELECT id, sync_code, prefs FROM users WHERE sync_code = ?')
    .bind(code)
    .first<{ id: string; sync_code: string; prefs: string | null }>();
  if (!row) {
    await new Promise((r) => setTimeout(r, 400)); // slows down guessing
    return json({ error: `הקוד ${formatSyncCode(code)} לא נמצא` }, 404);
  }
  const body: MeResponse = { userId: row.id, syncCode: row.sync_code, prefs: row.prefs ? sanitizePrefs(JSON.parse(row.prefs)) : null };
  return json(body);
};

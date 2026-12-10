// Cloudflare D1 (SQLite). Bound as DB in wrangler.toml. Without the binding, the
// endpoints that need it answer 503 and the site keeps working from the browser's copy.
export interface Env {
  DB?: D1Database;
}

let schema: Promise<unknown> | null = null;

/** The database, with tables created on first use (no separate migration step). */
export async function getDb(env: Env): Promise<D1Database | null> {
  if (!env.DB) return null;
  schema ??= env.DB.exec(
    'CREATE TABLE IF NOT EXISTS users (' +
      'id TEXT PRIMARY KEY, sync_code TEXT NOT NULL UNIQUE, prefs TEXT, ' +
      'created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)',
  ).catch((e) => {
    schema = null; // retry next time
    throw e;
  });
  await schema;
  return env.DB;
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

export const noDb = () => json({ error: 'storage not configured' }, 503);

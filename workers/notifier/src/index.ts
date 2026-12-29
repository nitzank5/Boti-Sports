// Nitzo Sports notifier: a Cloudflare Worker that runs every minute (cron) and sends push
// notifications to the devices saved by the site (D1, same database as the site).
// It reads match data from the site's own API (already cached and corrected there), so it
// stays small: no scraping here. See README "התראות".
import type { HighlightsResponse, MatchDetailResponse, NewsResponse, TodayResponse, Match, StoryKind } from '../../../shared/types';
import { sanitizePushOpts } from '../../../shared/push';
import { sanitizePrefs } from '../../../shared/prefs';
import { pushSchema, sendPush, vapidKeys, VAPID_SUBJECT, type SubRow } from '../../../functions/_lib/webpush';
import { jerusalemDate, addDays } from '../../../functions/_lib/time';
import { digestNotes, highlightNotes, isQuietHour, sourceAlerts, type SourceState, lineupNotes, liveNotes, needsDetail, newsNotes, reminders, snapshot, type Outgoing, type Recipient, type SentNews, type Snapshot } from './plan';

interface Env {
  DB: D1Database;
  SITE: string; // https://boti-sports.pages.dev
  NEWS_EVERY_MIN?: string; // how often to look for news (default 5)
  /** Devices (ids as Settings shows them, comma-separated) told when a source of the site breaks. */
  ADMIN_DEVICES?: string;
}

const getJson = async <T>(url: string): Promise<T | null> => {
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'nitzo-notifier' } });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
};

async function shortHash(s: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function run(env: Env, now = Date.now()): Promise<{ sent: number; failed: number }> {
  const db = env.DB;
  await pushSchema(db);
  await db.prepare("INSERT OR REPLACE INTO push_meta (k, v) VALUES ('last_run', ?)").bind(String(now)).run();

  const rows = (
    await db.prepare('SELECT s.endpoint, s.user_id, s.p256dh, s.auth, s.opts, s.created_at, u.prefs FROM push_subs s LEFT JOIN users u ON u.id = s.user_id').all<SubRow>()
  ).results;
  if (rows.length === 0) return { sent: 0, failed: 0 };
  const subs = await Promise.all(
    rows.map(async (r) => ({
      row: r,
      rec: {
        id: await shortHash(r.endpoint),
        opts: sanitizePushOpts(JSON.parse(r.opts)),
        favorites: new Set(r.prefs ? sanitizePrefs(JSON.parse(r.prefs)).favorites : []),
        since: r.created_at,
      } satisfies Recipient & { since: number },
    })),
  );
  const recipients = subs.map((s) => s.rec);
  const out: Outgoing[] = [];

  // The site's sources, every half hour: tell the owner's devices when one has been down for a while.
  const admins = new Set((env.ADMIN_DEVICES ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  if (admins.size > 0 && new Date(now).getUTCMinutes() % 30 === 19) {
    const health = await getJson<Record<string, string>>(`${env.SITE}/api/health`);
    if (health) {
      const saved = await db.prepare("SELECT v FROM push_meta WHERE k = 'source_state'").first<{ v: string }>();
      const { state, alerts } = sourceAlerts(health, saved ? (JSON.parse(saved.v) as SourceState) : {}, now);
      await db.prepare("INSERT OR REPLACE INTO push_meta (k, v) VALUES ('source_state', ?)").bind(JSON.stringify(state)).run();
      for (const a of alerts)
        for (const r of recipients.filter((x) => admins.has(x.id)))
          out.push({ key: `${a.key}:${r.id}`, to: r, msg: { title: a.title, body: a.body, tag: a.key, url: '/api/health' } });
    }
  }
  const allFavs = new Set(recipients.flatMap((r) => [...r.favorites]));
  if (allFavs.size === 0 && out.length === 0) return { sent: 0, failed: 0 };

  const newsTitles = new Map<Outgoing, string>();
  const updates: D1PreparedStatement[] = [];

  // News about my teams: every few minutes (the site refreshes its news every 10).
  const every = Math.max(1, Number(env.NEWS_EVERY_MIN) || 5);
  if (new Date(now).getUTCMinutes() % every === 0 && !isQuietHour(now) && recipients.some((r) => r.opts.news && r.favorites.size > 0)) {
    const news = await getJson<NewsResponse>(`${env.SITE}/api/news?league=all`);
    if (news) {
      const sent = (await db.prepare('SELECT rid, title, at FROM push_news WHERE at > ?').bind(now - 24 * 3600_000).all<SentNews>()).results;
      // Articles grouped into stories by the site: one notification per story.
      const storyOf = new Map<string, { id: string; importance: number; kind: StoryKind }>();
      for (const st of news.stories ?? []) for (const id of st.items) storyOf.set(id, { id: st.id, importance: st.importance, kind: st.kind });
      const items = news.items.map((i) => ({ ...i, story: storyOf.get(i.id) }));
      const sentStories = new Set(
        (await db.prepare("SELECT key FROM push_sent WHERE key LIKE 'ns:%' AND at > ?").bind(now - 2 * 86400_000).all<{ key: string }>()).results.map((r) => r.key.slice(3)),
      );
      for (const o of newsNotes(items, subs.map((x) => x.rec), sent, now, { on: !!news.stories, sentStories })) {
        out.push(o);
        newsTitles.set(o, o.title);
      }
    }
  }

  // Today's matches (live-corrected by the site). Late in the evening, also tomorrow's (reminders after midnight).
  const today = jerusalemDate(new Date(now));
  const lists = [getJson<TodayResponse>(`${env.SITE}/api/today`)];
  if (jerusalemDate(new Date(now + 75 * 60_000)) !== today) lists.push(getJson<TodayResponse>(`${env.SITE}/api/today?date=${addDays(today, 1)}`));
  const seen = new Map<number, Match>();
  for (const l of await Promise.all(lists)) for (const m of l?.matches ?? []) if (!seen.has(m.id)) seen.set(m.id, m);
  const mine = [...seen.values()].filter((m) => allFavs.has(m.home.id) || allFavs.has(m.away.id));
  out.push(...reminders(mine, recipients, now));
  out.push(...digestNotes(mine.filter((m) => jerusalemDate(new Date(m.kickoff)) === today), recipients, today, now));

  // Highlights, every half hour: the site keeps what it sees in D1 (a feed holds only its latest
  // videos), so asking keeps that list whole even when nobody opens the site. Then tell the fans
  // of a finished match (today's or yesterday's) that its video is up.
  if (new Date(now).getUTCMinutes() % 30 === 7) {
    const [hl, yesterday] = await Promise.all([
      getJson<HighlightsResponse>(`${env.SITE}/api/highlights`),
      getJson<TodayResponse>(`${env.SITE}/api/today?date=${addDays(today, -1)}`),
    ]);
    const finished = [...mine, ...(yesterday?.matches ?? []).filter((m) => allFavs.has(m.home.id) || allFavs.has(m.away.id))];
    if (hl) out.push(...highlightNotes(finished, hl.items, subs.map((x) => x.rec), now));
  }

  // Saved state of these matches.
  const ids = mine.map((m) => m.id);
  const states = new Map<number, Snapshot>();
  const st = ids.length === 0 ? { results: [] as { match_id: number; state: string }[] } : await db.prepare(`SELECT match_id, state FROM push_state WHERE match_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ match_id: number; state: string }>();
  for (const r of st.results) states.set(r.match_id, JSON.parse(r.state));

  await Promise.all(
    mine
      .filter((m) => needsDetail(m, now, states.get(m.id) ?? null))
      .map(async (m) => {
        const d = await getJson<MatchDetailResponse>(`${env.SITE}/api/match?id=${m.id}`);
        if (!d) return;
        const x = d.match;
        out.push(...lineupNotes(x, d.lineups.home.length > 0 && d.lineups.away.length > 0, recipients, now));
        // Track only once play may have started (kickoff passed), so a pre-match baseline is 0-0.
        if (x.status === 'pre' && Date.parse(x.kickoff) > now) return;
        const cur = snapshot(x.status, x.home.score, x.away.score, d.events);
        const prev = states.get(m.id) ?? null;
        out.push(...liveNotes(x, prev, cur, d.events, recipients));
        if (JSON.stringify(prev) !== JSON.stringify(cur)) {
          updates.push(db.prepare('INSERT OR REPLACE INTO push_state (match_id, state, at) VALUES (?, ?, ?)').bind(m.id, JSON.stringify(cur), now));
        }
      }),
  );

  // Keyed messages go out once: skip keys already sent.
  const keys = out.map((o) => o.key).filter((k): k is string => !!k);
  const sentKeys = new Set<string>();
  for (let i = 0; i < keys.length; i += 50) {
    const part = keys.slice(i, i + 50);
    const r = await db.prepare(`SELECT key FROM push_sent WHERE key IN (${part.map(() => '?').join(',')})`).bind(...part).all<{ key: string }>();
    for (const x of r.results) sentKeys.add(x.key);
  }
  const todo = out.filter((o) => !o.key || !sentKeys.has(o.key));

  let sent = 0;
  let failed = 0;
  if (todo.length > 0) {
    const vapid = await vapidKeys(db);
    const byId = new Map(subs.map((s) => [s.rec.id, s.row]));
    const gone = new Set<string>();
    await Promise.all(
      todo.map(async (o) => {
        const row = byId.get(o.to.id)!;
        const res = await sendPush(row, o.msg, vapid, VAPID_SUBJECT);
        if (res === 'ok') {
          sent++;
          if (o.key) updates.push(db.prepare('INSERT OR REPLACE INTO push_sent (key, at) VALUES (?, ?)').bind(o.key, now));
          const title = newsTitles.get(o);
          if (title) updates.push(db.prepare('INSERT INTO push_news (rid, title, at) VALUES (?, ?, ?)').bind(o.to.id, title, now));
        } else {
          failed++;
          if (res === 'gone') gone.add(row.endpoint);
        }
      }),
    );
    for (const e of gone) updates.push(db.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(e));
  }
  // Housekeeping.
  updates.push(db.prepare('DELETE FROM push_sent WHERE at < ?').bind(now - 4 * 86400_000));
  updates.push(db.prepare('DELETE FROM push_state WHERE at < ?').bind(now - 3 * 86400_000));
  updates.push(db.prepare('DELETE FROM push_news WHERE at < ?').bind(now - 2 * 86400_000));
  await db.batch(updates);
  return { sent, failed };
}

export default {
  async scheduled(e: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(run(env, e.scheduledTime).then((r) => r.sent + r.failed > 0 && console.log(`sent ${r.sent}, failed ${r.failed}`)));
  },
  // Visiting the worker's address shows that it is alive; it never sends from here.
  async fetch(_req: Request, env: Env) {
    const r = await env.DB.prepare("SELECT v FROM push_meta WHERE k = 'last_run'").first<{ v: string }>().catch(() => null);
    return Response.json({ service: 'nitzo-notifier', lastRun: r ? new Date(Number(r.v)).toISOString() : null });
  },
};

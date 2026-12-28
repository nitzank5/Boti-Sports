// Groups news articles into stories ("the same event, told by several sites") and rates how
// important each story is, with a small AI model (Claude Haiku 5.5). Grouping is incremental:
// only articles not seen before are sent, together with the recent stories they may join, and
// the result is saved in D1. Without an API key, or when the call fails, the news simply shows
// every article on its own, as before.
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import type { NewsItem, NewsStory, StoryKind } from '../../shared/types';

export const STORY_MODEL = 'claude-haiku-5-5';
const STORY_WINDOW_MS = 48 * 3600_000; // a new article may join a story from the last 48 hours
const MAX_NEW_PER_CALL = 60; // the whole feed fits in one call, so a first run sees every article together
const MAX_STORIES_IN_PROMPT = 60;
const AI_WAIT_MS = 8000; // longer than this: answer without the new grouping, save it for next time
const KINDS: StoryKind[] = ['match', 'transfer', 'club', 'discipline', 'opinion', 'promo', 'other'];

interface StoryRow {
  id: string;
  label: string;
  importance: number;
  kind: StoryKind;
  updated_at: number;
}

let schema: Promise<unknown> | null = null;
function storySchema(db: D1Database) {
  schema ??= db
    .batch([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS news_stories (id TEXT PRIMARY KEY, label TEXT NOT NULL, importance INTEGER NOT NULL, kind TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)',
      ),
      db.prepare('CREATE TABLE IF NOT EXISTS news_story_items (item_id TEXT PRIMARY KEY, story_id TEXT NOT NULL, at INTEGER NOT NULL)'),
      db.prepare('CREATE INDEX IF NOT EXISTS news_stories_updated ON news_stories (updated_at)'),
      db.prepare('CREATE TABLE IF NOT EXISTS news_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL)'),
    ])
    .catch((e) => {
      schema = null;
      throw e;
    });
  return schema;
}

// ---- The AI call -------------------------------------------------------------------------

const OUTPUT = {
  type: 'object',
  properties: {
    assignments: {
      type: 'array',
      items: {
        type: 'object',
        properties: { item: { type: 'integer' }, story: { type: 'string' } },
        required: ['item', 'story'],
        additionalProperties: false,
      },
    },
    new_stories: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          label: { type: 'string' },
          importance: { type: 'integer', enum: [1, 2, 3, 4, 5] },
          kind: { type: 'string', enum: KINDS },
        },
        required: ['key', 'label', 'importance', 'kind'],
        additionalProperties: false,
      },
    },
  },
  required: ['assignments', 'new_stories'],
  additionalProperties: false,
} as const;

export interface AiGrouping {
  assignments: { item: number; story: string }[];
  new_stories: { key: string; label: string; importance: number; kind: StoryKind }[];
}

const SYSTEM = `You organize an Israeli Hebrew sports news feed (football: Israeli Premier League, English Premier League, Champions League).
You get recent STORIES (id: label) and NEW ARTICLES (number, site, time, headline, summary).
For every new article decide which story it belongs to:
- An existing story id, if it reports the same specific event or affair (same match, same transfer, same disciplinary case, same coach decision). Different angles on that event count as the same story: the match report, both teams' reactions, players' and coaches' quotes, the fans' celebrations or anger, the disputed goal, and the injuries from that match all belong to that match's story.
- Otherwise a new story key ("N1", "N2", ...). Several new articles may share one new key.
Do not merge articles only because they share a team or a theme: "Maccabi Haifa signs a striker" and "Maccabi Haifa lost" are two stories, and so are two different contract decisions at the same club.
For each new story give:
- label: a short neutral Hebrew headline (up to 8 words) naming the teams or people involved.
- importance 1-5 for a fan of Israeli and English football: 5 = major (title race result, big completed transfer, a scandal that changes the table), 4 = notable match result or decision, 3 = solid club news, 2 = minor news or rumor, 1 = trivia, quotes by former players, polls, promotions.
- kind: match (result, report, reactions), transfer, club (coach, injuries, management), discipline (courts, suspensions, points), opinion (columns, interviews, ex-player quotes), promo (votes, sponsored, broadcast promos), other.
Every new article number must appear exactly once in assignments.`;

function describe(stories: StoryRow[], items: NewsItem[]): string {
  const time = (iso: string) => new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  const s = stories.length ? stories.map((r) => `${r.id}: ${r.label}`).join('\n') : '(none)';
  const n = items.map((i, k) => `[${k + 1}] ${i.source} · ${time(i.publishedAt)} · ${i.title}${i.summary ? ` — ${i.summary.slice(0, 160)}` : ''}`).join('\n');
  return `STORIES:\n${s}\n\nNEW ARTICLES:\n${n}`;
}

async function askModel(apiKey: string, stories: StoryRow[], items: NewsItem[]): Promise<AiGrouping> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 30_000 });
  const res = await client.messages.parse({
    model: STORY_MODEL,
    max_tokens: 8000,
    system: SYSTEM,
    output_config: { effort: 'low', format: jsonSchemaOutputFormat(OUTPUT) },
    messages: [{ role: 'user', content: describe(stories, items) }],
  });
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) {
    throw new Error(`no usable output (stop_reason ${res.stop_reason})`);
  }
  return res.parsed_output as AiGrouping;
}

// ---- Applying the answer (pure, tested) ---------------------------------------------------

export interface Plan {
  newStories: { id: string; label: string; importance: number; kind: StoryKind }[];
  links: { itemId: string; storyId: string }[];
  touched: string[]; // existing stories that got an article
}

/**
 * Turns the model's answer into rows. Anything it got wrong (an unknown story id, an article
 * left out or listed twice) falls back to "the article is a story of its own".
 */
export function planFromAi(ai: AiGrouping, items: NewsItem[], known: Set<string>, newId: (n: number) => string): Plan {
  const plan: Plan = { newStories: [], links: [], touched: [] };
  const keyToId = new Map<string, string>();
  let next = 0;
  for (const s of ai.new_stories) {
    if (keyToId.has(s.key) || known.has(s.key)) continue;
    const id = newId(next++);
    keyToId.set(s.key, id);
    const importance = Math.min(5, Math.max(1, Math.round(s.importance)));
    const kind = KINDS.includes(s.kind) ? s.kind : 'other';
    plan.newStories.push({ id, label: s.label.trim().slice(0, 80) || '—', importance, kind });
  }
  const used = new Set<string>();
  const linked = new Set<number>();
  for (const a of ai.assignments) {
    const item = items[a.item - 1];
    if (!item || linked.has(a.item)) continue;
    const storyId = known.has(a.story) ? a.story : keyToId.get(a.story);
    if (!storyId) continue;
    linked.add(a.item);
    used.add(storyId);
    plan.links.push({ itemId: item.id, storyId });
    if (known.has(storyId) && !plan.touched.includes(storyId)) plan.touched.push(storyId);
  }
  items.forEach((item, k) => {
    if (linked.has(k + 1)) return;
    const id = newId(next++);
    plan.newStories.push({ id, label: item.title.slice(0, 80), importance: 2, kind: 'other' });
    plan.links.push({ itemId: item.id, storyId: id });
    used.add(id);
  });
  plan.newStories = plan.newStories.filter((s) => used.has(s.id)); // drop stories no article joined
  return plan;
}

// ---- Entry point --------------------------------------------------------------------------

export interface StoryEnv {
  DB?: D1Database;
  ANTHROPIC_API_KEY?: string;
}

/**
 * The stories of these articles. With `group` (the "all leagues" feed), new articles are
 * first sent to the model; the per-league feeds only read what was saved.
 */
export async function storiesFor(
  env: StoryEnv,
  ctx: { waitUntil(p: Promise<unknown>): void },
  items: NewsItem[],
  group: boolean,
  now = Date.now(),
): Promise<NewsStory[] | undefined> {
  const db = env.DB;
  if (!db || !env.ANTHROPIC_API_KEY) return undefined;
  try {
    await storySchema(db);
    if (group) {
      // The last outcome is kept in news_meta, so a failing key or model shows up without logs.
      const note = (k: string, v: string) => db.prepare('INSERT OR REPLACE INTO news_meta (k, v, at) VALUES (?, ?, ?)').bind(k, v.slice(0, 500), Date.now()).run();
      const work = groupNew(db, env.ANTHROPIC_API_KEY, items, now)
        .then((n) => (n > 0 ? note('last_ok', `${n} articles`) : undefined))
        .catch((e) => {
          console.error('story grouping failed', e);
          return note('last_error', e instanceof Error ? `${e.name}: ${e.message}` : String(e));
        });
      ctx.waitUntil(work);
      await Promise.race([work, new Promise((r) => setTimeout(r, AI_WAIT_MS))]);
    }
    return await readStories(db, items);
  } catch (e) {
    console.error('stories unavailable', e);
    return undefined;
  }
}

async function readStories(db: D1Database, items: NewsItem[]): Promise<NewsStory[]> {
  if (items.length === 0) return [];
  const ids = items.map((i) => i.id);
  const links = (
    await db.prepare(`SELECT item_id, story_id FROM news_story_items WHERE item_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ item_id: string; story_id: string }>()
  ).results;
  const storyIds = [...new Set(links.map((l) => l.story_id))];
  if (storyIds.length === 0) return [];
  const rows = (
    await db.prepare(`SELECT id, label, importance, kind FROM news_stories WHERE id IN (${storyIds.map(() => '?').join(',')})`).bind(...storyIds).all<StoryRow>()
  ).results;
  const order = new Map(ids.map((id, k) => [id, k]));
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    importance: r.importance,
    kind: r.kind,
    items: links.filter((l) => l.story_id === r.id).map((l) => l.item_id).sort((a, b) => order.get(a)! - order.get(b)!),
  }));
}

async function groupNew(db: D1Database, apiKey: string, items: NewsItem[], now: number): Promise<number> {
  const ids = items.map((i) => i.id);
  if (ids.length === 0) return 0;
  const done = new Set(
    (await db.prepare(`SELECT item_id FROM news_story_items WHERE item_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ item_id: string }>()).results.map((r) => r.item_id),
  );
  // Oldest first, so a story starts from its first report.
  const fresh = items
    .filter((i) => !done.has(i.id) && now - Date.parse(i.publishedAt) < STORY_WINDOW_MS)
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt))
    .slice(0, MAX_NEW_PER_CALL);
  if (fresh.length === 0) return 0;

  const recent = (
    await db.prepare('SELECT id, label, importance, kind, updated_at FROM news_stories WHERE updated_at > ? ORDER BY updated_at DESC LIMIT ?').bind(now - STORY_WINDOW_MS, MAX_STORIES_IN_PROMPT).all<StoryRow>()
  ).results;
  const ai = await askModel(apiKey, recent, fresh);

  const stamp = now.toString(36);
  const plan = planFromAi(ai, fresh, new Set(recent.map((r) => r.id)), (n) => `s${stamp}${n}`);
  const writes: D1PreparedStatement[] = [];
  for (const s of plan.newStories) {
    writes.push(db.prepare('INSERT OR IGNORE INTO news_stories (id, label, importance, kind, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(s.id, s.label, s.importance, s.kind, now, now));
  }
  for (const l of plan.links) {
    // OR IGNORE: if two requests grouped the same article at once, the first answer stays.
    writes.push(db.prepare('INSERT OR IGNORE INTO news_story_items (item_id, story_id, at) VALUES (?, ?, ?)').bind(l.itemId, l.storyId, now));
  }
  for (const id of plan.touched) writes.push(db.prepare('UPDATE news_stories SET updated_at = ? WHERE id = ?').bind(now, id));
  // Housekeeping: articles leave the feed within ~2 days.
  writes.push(db.prepare('DELETE FROM news_story_items WHERE at < ?').bind(now - 5 * 86400_000));
  writes.push(db.prepare('DELETE FROM news_stories WHERE updated_at < ?').bind(now - 5 * 86400_000));
  await db.batch(writes);
  return plan.links.length;
}

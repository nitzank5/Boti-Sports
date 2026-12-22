// Ranking news stories (pure: the server groups the articles, the browser ranks them,
// because "my teams" differs per device).
import type { NewsItem, NewsResponse, NewsStory } from './types';
import { mainTeam } from './teams';

export interface StoryView {
  id: string;
  label: string;
  lead: NewsItem; // the article shown on the card
  items: NewsItem[]; // all its articles, newest first (lead included)
  sources: string[]; // distinct sites, lead's first
  latest: number; // ms, newest article
  mine: boolean; // about one of my teams
  score: number;
}

export const TOP_COUNT = 5;
const TOP_MAX_AGE_MS = 24 * 3600_000;
const KIND_BONUS: Partial<Record<NewsStory['kind'], number>> = { opinion: -1, promo: -3 };

/**
 * Importance now: the AI's 1–5, plus coverage by several sites, plus my teams,
 * minus age (about a point per 8 hours).
 */
export function storyScore(s: Pick<NewsStory, 'importance' | 'kind'>, sources: number, mine: boolean, latest: number, now: number): number {
  const ageHours = Math.max(0, now - latest) / 3600_000;
  return s.importance + 1.2 * (sources - 1) + (mine ? 3 : 0) + (KIND_BONUS[s.kind] ?? 0) - ageHours / 8;
}

/** The article to show for a story: the newest one with a picture, else the newest. */
const pickLead = (items: NewsItem[]) => items.find((i) => i.image) ?? items[0];

/**
 * Stories to show: `top` (the most important now, only when the server grouped the news)
 * and `rest` (every other story, newest first). An article belongs to exactly one story.
 */
export function rankStories(data: Pick<NewsResponse, 'items' | 'stories'>, favs: Set<number>, now: number): { top: StoryView[]; rest: StoryView[] } {
  const byId = new Map(data.items.map((i) => [i.id, i]));
  const grouped: NewsStory[] = [];
  const seen = new Set<string>();
  for (const s of data.stories ?? []) {
    const ids = s.items.filter((id) => byId.has(id) && !seen.has(id));
    ids.forEach((id) => seen.add(id));
    if (ids.length > 0) grouped.push({ ...s, items: ids });
  }
  // Articles the server did not group (yet) stand alone.
  for (const i of data.items) {
    if (!seen.has(i.id)) grouped.push({ id: `item:${i.id}`, label: i.title, importance: 2, kind: 'other', items: [i.id] });
  }

  const views = grouped.map((s): StoryView => {
    const items = s.items.map((id) => byId.get(id)!).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    const lead = pickLead(items);
    const sources = [...new Set([lead.source, ...items.map((i) => i.source)])];
    const latest = Date.parse(items[0].publishedAt);
    const mine = favs.size > 0 && items.some((i) => {
      const t = mainTeam(i.title, i.summary);
      return !!t && favs.has(t.id);
    });
    return { id: s.id, label: s.label, lead, items, sources, latest, mine, score: storyScore(s, sources.length, mine, latest, now) };
  });

  const top = data.stories
    ? views
        .filter((v) => now - v.latest < TOP_MAX_AGE_MS)
        .sort((a, b) => b.score - a.score)
        .slice(0, TOP_COUNT)
    : [];
  const inTop = new Set(top.map((v) => v.id));
  const rest = views.filter((v) => !inTop.has(v.id)).sort((a, b) => b.latest - a.latest);
  return { top, rest };
}

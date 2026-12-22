import { describe, expect, it } from 'vitest';
import type { NewsItem } from '../shared/types';
import { rankStories } from '../shared/stories';
import { planFromAi } from '../functions/_lib/stories';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const item = (id: string, title: string, hoursAgo: number, source = 'ONE', image: string | null = null): NewsItem => ({
  id, title, summary: '', link: `https://x/${id}`, source, leagues: ['isr'], publishedAt: new Date(NOW - hoursAgo * 3600_000).toISOString(), image,
});

describe('rankStories', () => {
  const items = [
    item('a', 'גלעד קצב: גורפינקל חיכה למועדון גדול', 1),
    item('b', 'בגלל כוס קרטון: השער של מכבי ת"א נפסל', 2, 'ynet', 'img'),
    item('c', 'ליאני על הכוס: איפה העיניים של השופטים?', 3),
    item('d', 'הפועל ת"א החתימה בלם', 5, 'ספורט 1'),
    item('e', 'פרשת הכוס: ההתאחדות בודקת', 30, 'ONE'),
  ];
  const stories = [
    { id: 's1', label: 'פרשת הכוס', importance: 4, kind: 'discipline' as const, items: ['b', 'c', 'e'] },
    { id: 's2', label: 'קצב על גורפינקל', importance: 1, kind: 'opinion' as const, items: ['a'] },
    { id: 's3', label: 'הפועל ת"א החתימה בלם', importance: 3, kind: 'transfer' as const, items: ['d'] },
  ];

  it('merges a story into one card and ranks by importance, coverage and my teams', () => {
    const { top, rest } = rankStories({ items, stories }, new Set([5]), NOW);
    // My team's story first, then the big story covered by two sites, the ex-player quote last.
    expect(top.map((v) => v.id)).toEqual(['s3', 's1', 's2']);
    expect(top[0].mine).toBe(true);
    const cup = top[1];
    expect(cup.lead.id).toBe('b'); // the newest article with a picture
    expect(cup.items.map((i) => i.id)).toEqual(['b', 'c', 'e']);
    expect(cup.sources).toEqual(['ynet', 'ONE']);
    expect(rest).toEqual([]);
    // Without favourites, the big story leads.
    expect(rankStories({ items, stories }, new Set(), NOW).top[0].id).toBe('s1');
  });

  it('without grouping: no top section, every article on its own, newest first', () => {
    const { top, rest } = rankStories({ items }, new Set(), NOW);
    expect(top).toEqual([]);
    expect(rest.map((v) => v.lead.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('articles the server has not grouped yet stand alone; an article is never shown twice', () => {
    const { top, rest } = rankStories({ items, stories: [stories[0], { ...stories[1], items: ['a', 'b'] }] }, new Set(), NOW);
    const shown = [...top, ...rest].flatMap((v) => v.items.map((i) => i.id)).sort();
    expect(shown).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('planFromAi', () => {
  const fresh = [item('n1', 'א', 1), item('n2', 'ב', 1), item('n3', 'ג', 1), item('n4', 'ד', 1)];
  const id = (n: number) => `new${n}`;

  it('joins existing stories, creates new ones, and recovers from mistakes', () => {
    const plan = planFromAi(
      {
        assignments: [
          { item: 1, story: 's-old' }, // existing story
          { item: 2, story: 'N1' },
          { item: 3, story: 'N1' }, // two new articles, one new story
          { item: 3, story: 'N2' }, // listed twice: first answer wins
          { item: 9, story: 'N1' }, // no such article
        ],
        new_stories: [
          { key: 'N1', label: 'סיפור חדש', importance: 7, kind: 'match' },
          { key: 'N2', label: 'לא בשימוש', importance: 2, kind: 'other' },
        ],
      },
      fresh,
      new Set(['s-old']),
      id,
    );
    expect(plan.touched).toEqual(['s-old']);
    expect(plan.links).toEqual([
      { itemId: 'n1', storyId: 's-old' },
      { itemId: 'n2', storyId: 'new0' },
      { itemId: 'n3', storyId: 'new0' },
      { itemId: 'n4', storyId: 'new2' }, // left out by the model: a story of its own
    ]);
    expect(plan.newStories).toEqual([
      { id: 'new0', label: 'סיפור חדש', importance: 5, kind: 'match' }, // importance clamped
      { id: 'new2', label: 'ד', importance: 2, kind: 'other' },
    ]);
  });
});

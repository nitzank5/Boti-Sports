import { describe, expect, it } from 'vitest';
import { articleShareText, matchShareText } from '../src/lib/share';
import type { Match } from '../shared/types';

const m = (o: Partial<Match> = {}): Match =>
  ({
    id: 77, league: 'cup', round: 'שמינית גמר', status: 'pre', kickoff: '2099-12-26T18:30:00Z', minute: null,
    home: { id: 5, name: 'הפועל ת"א', score: null, logo: '' }, away: { id: 3, name: 'מכבי ת"א', score: null, logo: '' },
    ...o,
  }) as Match;

describe('share text', () => {
  it('match before, during and after', () => {
    expect(matchShareText(m())).toMatch(/^⚽ הפועל ת"א נגד מכבי ת"א\n.*20:30\nגביע המדינה · שמינית גמר\nhttps:\/\/boti-sports\.pages\.dev\/\?match=77#today$/);
    const score = { home: { ...m().home, score: 2 }, away: { ...m().away, score: 1 } };
    expect(matchShareText(m({ status: 'live', minute: "67'", ...score })).split('\n')[0]).toBe(`🔴 חי (67'): הפועל ת"א 1-2 מכבי ת"א`);
    expect(matchShareText(m({ status: 'post', ...score })).split('\n')[0]).toBe('🏁 סיום: הפועל ת"א 1-2 מכבי ת"א');
  });
  it('article links to the source', () => {
    expect(articleShareText({ title: 'כותרת', link: 'https://one.co.il/a/1' } as never)).toBe('📰 כותרת\nhttps://one.co.il/a/1');
  });
});

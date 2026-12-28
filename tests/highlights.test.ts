import { describe, expect, it } from 'vitest';
import { eplHighlight, isrHighlight, parseFeed } from '../functions/_lib/sources/youtube-highlights';

const e = (title: string) => ({ id: 'v1', title, published: '2026-12-27T20:00:00+00:00' });

describe('YouTube highlights', () => {
  it('reads a feed and unescapes titles', () => {
    const xml = `<feed><entry><yt:videoId>abc</yt:videoId><title>מחזור 15 | תקציר: מכבי חיפה - מכבי ת&quot;א 1-0</title><published>2026-12-22T10:00:00+00:00</published></entry></feed>`;
    expect(parseFeed(xml)).toEqual([{ id: 'abc', title: 'מחזור 15 | תקציר: מכבי חיפה - מכבי ת"א 1-0', published: '2026-12-22T10:00:00+00:00' }]);
    expect(() => parseFeed('<html>')).toThrow();
  });

  it("Ligat Ha'Al: the match, not the extended cut or the second league", () => {
    expect(isrHighlight(e('מחזור 15 | תקציר: מכבי חיפה - מכבי ת"א 1-0'))).toMatchObject({ title: 'מכבי חיפה - מכבי ת"א 1-0', league: 'isr' });
    expect(isrHighlight(e('מחזור 15 | תקציר מורחב: מכבי חיפה - מכבי ת"א 1-0'))).toBeNull();
    expect(isrHighlight(e('מחזור 17 | תקציר: הפועל כפר שלם - בני יהודה ת"א 3-2'))).toBeNull();
    expect(isrHighlight(e('שחקן המחזור ה-15 בליגת Winner: מתאוס דאבו'))).toBeNull();
  });

  it('Premier League: Hebrew title from the Sky title; other videos dropped', () => {
    expect(eplHighlight(e('Disasi header cancels out Havertz goal ❌ | Crystal Palace 1-1 Arsenal | Premier League Highlights'))).toMatchObject({
      title: 'קריסטל פאלאס - ארסנל 1-1',
      teams: [4720, 49],
    });
    expect(eplHighlight(e('Rashford stunner! 🔥 | Man Utd 2-0 Forest | Premier League Highlights'))?.teams).toEqual([56, 4717]);
    expect(eplHighlight(e('The BEST Premier League goals of 2026'))).toBeNull();
  });
});

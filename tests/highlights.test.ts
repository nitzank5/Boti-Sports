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

import { parseList } from '../functions/_lib/sources/walla-highlights';

describe('Walla highlights', () => {
  const item = (id: number, h3: string, p: string, date: string, style = '') =>
    `<li><a href="https://sports.walla.co.il/item/${id}">${style}<article class="x"><figure></figure><div class="content"><h3>${h3}</h3><p>${p}</p><footer><div class="pub-date" style="margin-left:10px">${date}</div></footer></div></article></a></li>`;
  const html = [
    item(1, '90 דקות לענאן חלאילי, קריסטל פאלאס חילצה 1:1 מפתיע מארסנל | צפו', 'הישראלי רשם הופעה טובה', '22:53 27/12/2026', '<style data-emotion="css x">.a{b:c}</style>'),
    item(2, 'פתאום היא מתפרצת: 2:4 גדול להפועל תל אביב בדרבי הגביע', 'ניצחה את מכבי תל אביב', '21:59 27/12/2026'),
    item(3, 'בן משה בלט: אילת ניצחה את העמק 69:74', 'כדורסל', '20:00 27/12/2026'),
    item(4, 'החמצה גדולה לאוסקר גלוך, אייאקס סיימה ב-0:0', 'מול גו אהד', '19:00 27/12/2026'),
  ].join('');

  it('football matches of our competitions only, with Hebrew prefixes', () => {
    const l = parseList(html);
    expect(l.map((h) => [h.id, h.league, h.teams])).toEqual([
      ['walla:1', 'epl', [4720, 49]],
      ['walla:2', 'cup', [5, 3]],
    ]);
    expect(l[0]).toMatchObject({ title: '90 דקות לענאן חלאילי, קריסטל פאלאס חילצה 1:1 מפתיע מארסנל', published: '2026-12-27T20:53:00.000Z', url: 'https://sports.walla.co.il/item/1' });
  });
});

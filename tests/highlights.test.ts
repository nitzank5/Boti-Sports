import { describe, expect, it } from 'vitest';
import { isrHighlight, parseFeed } from '../functions/_lib/sources/youtube-highlights';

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

});

import { parseList, parseMedia } from '../functions/_lib/sources/walla-highlights';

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

  it('reads the picture and the HLS video from the article', () => {
    const page = `<meta property="og:image" content="https://images.wcdn.co.il/a.jpg"/><script>{"@type": "VideoObject", "contentUrl": "https://armageddon-media-proxy.walla.cloud/walla/destination/4129392/hls/1280x720/index.m3u8"}</script>`;
    expect(parseMedia(page)).toEqual({ image: 'https://images.wcdn.co.il/a.jpg', video: 'https://armageddon-media-proxy.walla.cloud/walla/destination/4129392/hls/1280x720/index.m3u8' });
    expect(parseMedia('<html></html>')).toEqual({ image: null, video: null });
  });
});

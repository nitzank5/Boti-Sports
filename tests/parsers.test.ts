// Parser tests run against saved real responses in tests/fixtures.
// When a site changes: save a fresh response over the fixture, run `npm test`, fix the parser.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseOneLeague } from '../functions/_lib/sources/one-league';
import { parseTelesport } from '../functions/_lib/sources/telesport';
import { parseOneNews } from '../functions/_lib/sources/one-news';
import { parseSport1 } from '../functions/_lib/sources/sport1';
import { currentRound, roundOrder } from '../shared/rounds';
import { parseOneMatch, parseOneMatchLive } from '../functions/_lib/sources/one-match';
import { formatSyncCode, isSyncCode, isUserId, newSyncCode, normalizeSyncCode, sanitizePrefs } from '../shared/prefs';
import { parseOneTeam } from '../functions/_lib/sources/one-team';
import { parseHaaretz } from '../functions/_lib/sources/haaretz';
import { parseYnet } from '../functions/_lib/sources/ynet';
import { findChannels, mentionsLeague } from '../functions/_lib/teams';
import { jerusalemDate, jerusalemLocalToIso } from '../functions/_lib/time';
import type { Broadcast, Match } from '../shared/types';

const fx = (f: string) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const isIso = (s: string) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s);

describe('time', () => {
  it('converts Jerusalem winter and summer time', () => {
    expect(jerusalemLocalToIso('2026-12-07T20:00:00')).toBe('2026-12-07T18:00:00.000Z');
    expect(jerusalemLocalToIso('2026-07-01T20:00:00')).toBe('2026-07-01T17:00:00.000Z');
  });
  it('gives the Jerusalem date', () => {
    expect(jerusalemDate(new Date('2026-12-07T22:30:00Z'))).toBe('2026-12-08');
  });
});

describe('ONE league', () => {
  const league = parseOneLeague(JSON.parse(fx('one-league.json')), 'isr');
  it('parses fixtures', () => {
    expect(league.matches.length).toBe(6);
    const done = league.matches.filter((m) => m.status === 'post');
    const todo = league.matches.filter((m) => m.status === 'pre');
    expect(done.length).toBe(3);
    expect(todo.every((m) => m.home.score === null && m.away.score === null)).toBe(true);
    expect(league.matches.every((m) => isIso(m.kickoff) && m.home.name && m.away.name)).toBe(true);
  });
  it('parses standings', () => {
    expect(league.groups[0].rows.length).toBe(4);
    expect(typeof league.groups[0].rows[0].goalDifference).toBe('number');
  });
  it('formats live minute', () => {
    const raw = JSON.parse(fx('one-league.json'));
    const m = Object.values<any[]>(raw.matches)[1][0];
    Object.assign(m, { isLive: true, isStarted: true, minute: 90, addMinute: 3 });
    m.homeTeam.score = 1; m.awayTeam.score = 0;
    const live = parseOneLeague(raw, 'isr').matches.find((x) => x.id === m.id)!;
    expect(live.status).toBe('live');
    expect(live.minute).toBe("90+3'");
  });
  it('rejects an unexpected shape', () => {
    expect(() => parseOneLeague({} as any, 'isr')).toThrow();
  });
});

describe('Telesport TV', () => {
  const items = parseTelesport(fx('telesport.html'));
  it('reads the schedule from the page payload', () => {
    expect(items.length).toBeGreaterThan(100);
    expect(items.every((b) => isIso(b.start) && b.channel.name && /^\d{4}-\d{2}-\d{2}$/.test(b.day))).toBe(true);
    expect(new Set(items.map((b) => b.id)).size).toBe(items.length);
  });
  it('uses the real time and the source\'s sport tag', () => {
    const arsenal = items.find((b) => b.title.startsWith('ארסנל - בורנמות'))!;
    expect(arsenal.start).toBe('2026-12-13T14:00:00.000Z'); // 16:00 in Israel
    expect(arsenal.day).toBe('2026-12-13');
    expect(arsenal.channel.name).toBe('ספורט 1');
    expect(arsenal.football).toBe(true);
    expect(items.some((b) => !b.football && b.title.includes('מיאמי היט'))).toBe(true);
  });
  it('fails loudly on a page without a schedule', () => {
    expect(() => parseTelesport('<html></html>')).toThrow();
  });
});

describe('news parsers', () => {
  const check = (items: { title: string; link: string; publishedAt: string }[]) => {
    expect(items.length).toBeGreaterThan(0);
    for (const i of items) {
      expect(i.title.length).toBeGreaterThan(3);
      expect(i.link).toMatch(/^https:\/\//);
      expect(isIso(i.publishedAt)).toBe(true);
    }
  };
  it('ONE', () => check(parseOneNews(JSON.parse(fx('one-news.json')), 'isr')));
  it('Sport1', () => check(parseSport1(JSON.parse(fx('sport1.json')), 'isr')));
  it('ynet (only classified football items)', () => {
    const items = parseYnet(fx('ynet.xml'));
    check(items);
    expect(items.every((i) => i.leagues.length > 0 && i.link.includes('soccer'))).toBe(true);
  });
  it('Haaretz (only football under /sport/, larger image)', () => {
    const items = parseHaaretz(fx('haaretz.xml'));
    check(items);
    expect(items.length).toBeGreaterThanOrEqual(3);
    expect(items.every((i) => i.link.includes('/sport/') && i.link.includes('soccer'))).toBe(true);
    expect(items.some((i) => i.image?.includes('width=400'))).toBe(true);
  });
});

describe('matching', () => {
  const b = (event: string, start: string, competition = 'ליגת העל Winner'): Broadcast => ({
    id: Math.random(), title: `${competition}: ${event}`, competition, event, start,
    day: start.slice(0, 10), channel: { name: 'ספורט 1', logo: null }, football: true,
  });
  const match = {
    league: 'isr' as const,
    kickoff: '2026-12-07T18:00:00.000Z',
    home: { id: 17, name: 'בני סכנין', logo: null, score: null },
    away: { id: 5, name: 'הפועל ת"א', logo: null, score: null },
  };
  it('matches by names and time window', () => {
    expect(findChannels(match, [b('בני סכנין - הפועל ת"א', '2026-12-07T18:10:00.000Z')])).toHaveLength(1);
    expect(findChannels(match, [b('בני סכנין - הפועל תל אביב', '2026-12-07T18:00:00.000Z')])).toHaveLength(1);
  });
  it('rejects outside ±15 minutes or other teams', () => {
    expect(findChannels(match, [b('בני סכנין - הפועל ת"א', '2026-12-07T18:30:00.000Z')])).toHaveLength(0);
    expect(findChannels(match, [b('מכבי חיפה - בית"ר ירושלים', '2026-12-07T18:00:00.000Z')])).toHaveLength(0);
  });
  it('classifies text by league', () => {
    expect(mentionsLeague('הניצחון של מכבי תל אביב בטדי', 'isr')).toBe(true);
    expect(mentionsLeague('ארסנל ניצחה את צ\'לסי', 'epl')).toBe(true);
    expect(mentionsLeague('ערב גדול בליגת האלופות', 'ucl')).toBe(true);
    expect(mentionsLeague('ריאל מדריד ניצחה בלה ליגה', 'epl')).toBe(false);
  });
});

describe('favorites text match', () => {
  it('finds a favorite team in article text', async () => {
    const { mentionsAnyTeam, TEAMS } = await import('../shared/teams');
    const hta = TEAMS.filter((t) => t.id === 5); // הפועל ת"א
    expect(mentionsAnyTeam('בהפועל תל אביב רוצים להיצמד לפסגה', hta)).toBe(true);
    expect(mentionsAnyTeam('בהפועל ת"א רוצים להיצמד לפסגה', hta)).toBe(true);
    expect(mentionsAnyTeam('מכבי חיפה ניצחה', hta)).toBe(false);
  });
});

describe('slow source fallback', () => {
  const ctx = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}) };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  it('answers from the saved copy when the source is slow, then refreshes it', async () => {
    const { fromSource } = await import('../functions/_lib/cache');
    await fromSource(ctx, 'test:slow', 'test', async () => 'v1'); // saves v1
    const t0 = Date.now();
    const r = await fromSource(ctx, 'test:slow', 'test', async () => { await sleep(300); return 'v2'; }, { softTimeoutMs: 50 });
    expect(Date.now() - t0).toBeLessThan(250);
    expect(r.data).toBe('v1');
    expect(r.status.ok).toBe(true); // saved copy is recent: no notice
    await sleep(350);
    const r2 = await fromSource(ctx, 'test:slow', 'test', async () => { throw new Error('down'); });
    expect(r2.data).toBe('v2'); // background fetch refreshed the copy
  });
  it('waits for the source when there is no saved copy', async () => {
    const { fromSource } = await import('../functions/_lib/cache');
    const r = await fromSource(ctx, 'test:none', 'test', async () => { await sleep(100); return 'x'; }, { softTimeoutMs: 20 });
    expect(r.data).toBe('x');
  });
});

describe('stale notice threshold', () => {
  const ctx = { waitUntil: (p: Promise<unknown>) => void p.catch(() => {}) };
  it('shows a notice only when the saved copy is older than allowed', async () => {
    const { fromSource } = await import('../functions/_lib/cache');
    await fromSource(ctx, 'test:fresh', 'test', async () => ({ live: false }));
    const down = async (): Promise<{ live: boolean }> => { throw new Error('down'); };
    const lenient = await fromSource(ctx, 'test:fresh', 'test', down, { freshEnoughMs: () => 60_000 });
    expect(lenient.status.ok).toBe(true);
    const strict = await fromSource(ctx, 'test:fresh', 'test', down, { freshEnoughMs: () => 0 });
    expect(strict.status.ok).toBe(false);
    expect(strict.status.stale).toBe(true);
  });
});

describe('news de-duplication', () => {
  it('keeps query ids, drops tracking params', async () => {
    const { dedupeKey } = await import('../functions/api/news');
    expect(dedupeKey('https://example.com/articles.aspx?FolderID=64&docID=1'))
      .not.toBe(dedupeKey('https://example.com/articles.aspx?FolderID=64&docID=2'));
    expect(dedupeKey('https://www.one.co.il/Article/1.html?ref=rss')).toBe(dedupeKey('https://www.one.co.il/Article/1.html'));
    expect(dedupeKey('https://x.co.il/a?utm_source=y#top')).toBe('https://x.co.il/a');
  });
});

describe('rounds', () => {
  const m = (id: number, round: string, kickoff: string, status: Match['status']): Match => ({
    id, league: 'isr', round, kickoff, status, minute: null, channels: [],
    home: { id: 1, name: 'א', logo: null, score: null }, away: { id: 2, name: 'ב', logo: null, score: null },
  });
  const all = [
    m(1, 'מחזור 2', '2026-08-29T17:00:00Z', 'post'),
    m(2, 'מחזור 1', '2026-08-22T17:00:00Z', 'post'),
    m(3, 'מחזור 1', '2026-09-03T17:00:00Z', 'post'), // postponed game, played late
    m(4, 'מחזור 3', '2026-09-05T17:00:00Z', 'pre'),
  ];
  it('orders rounds by first kickoff', () => expect(roundOrder(all)).toEqual(['מחזור 1', 'מחזור 2', 'מחזור 3']));
  const now = Date.parse('2026-08-30T12:00:00Z'); // between rounds 2 and 3
  it('opens on the latest round with a result', () => expect(currentRound(all, undefined, now)).toBe('מחזור 2'));
  it('moves to the next round a day before it starts', () =>
    expect(currentRound(all, undefined, Date.parse('2026-09-04T20:00:00Z'))).toBe('מחזור 3'));
  it('stays on a round that is still being played', () =>
    expect(currentRound([...all, m(7, 'מחזור 2', '2026-09-04T18:00:00Z', 'pre')], undefined, Date.parse('2026-09-04T20:00:00Z'))).toBe('מחזור 2'));
  it('prefers a round in play', () => expect(currentRound([...all, m(5, 'מחזור 3', '2026-09-05T18:00:00Z', 'live')])).toBe('מחזור 3'));
  it('before the season: the first round', () => expect(currentRound([m(6, 'מחזור 1', '2026-08-22T17:00:00Z', 'pre')])).toBe('מחזור 1'));
});

describe('ONE team', () => {
  it('parses squad, coach and league stats', () => {
    const t = parseOneTeam(JSON.parse(fx('one-team.json')));
    expect(t.name).toBe('מכבי פ"ת');
    expect(t.coach).toBeTruthy();
    expect(t.squad.length).toBeGreaterThan(15);
    expect(t.squad[0].position).toBe('GK');
    // League stats, not all competitions: לירן חזן has 5 goals overall, 3 in the league.
    const p = t.squad.find((x) => x.id === 88217)!;
    expect(p.goals).toBe(3);
    expect(p.appearances).toBe(12);
  });
  it('fails loudly on a changed format', () => expect(() => parseOneTeam({} as never)).toThrow());
});

describe('ONE match (live correction)', () => {
  const raw = (o: object) => ({ id: 1, isLive: false, isStarted: false, minute: 0, addMinute: 0, homeTeam: { score: -1 }, awayTeam: { score: -1 }, ...o });
  it('live with added time', () =>
    expect(parseOneMatchLive(raw({ isLive: true, isStarted: true, minute: 45, addMinute: 2, homeTeam: { score: 2 }, awayTeam: { score: 1 } })))
      .toEqual({ status: 'live', minute: "45+2'", homeScore: 2, awayScore: 1 }));
  it('not started: no score', () => expect(parseOneMatchLive(raw({}))).toEqual({ status: 'pre', minute: null, homeScore: null, awayScore: null }));
  it('finished', () => expect(parseOneMatchLive(raw({ isStarted: true, homeTeam: { score: 0 }, awayTeam: { score: 3 } })).status).toBe('post'));
  it('half-time', () =>
    expect(parseOneMatchLive(raw({ isLive: true, isStarted: true, statusText: 'מחצית', homeTeam: { score: 2 }, awayTeam: { score: 1 } })).minute).toBe('מחצית'));
  it('fails loudly on a changed format', () => expect(() => parseOneMatchLive({} as never)).toThrow());
  it('events and lineups (fixture: Netanya 3-1 Petah Tikva)', () => {
    const d = parseOneMatch(JSON.parse(fx('one-match.json')));
    expect(d.live).toEqual({ status: 'post', minute: null, homeScore: 3, awayScore: 1 });
    expect(d.lineups.home).toHaveLength(11);
    expect(d.lineups.away).toHaveLength(11);
    expect(d.events.filter((e) => e.type === 'goal')).toHaveLength(4);
    const sub = d.events.find((e) => e.type === 'sub')!;
    expect(sub.player).toBeTruthy();
    expect(sub.playerIn).toBeTruthy();
    expect(d.events.some((e) => e.type === 'yellow')).toBe(true);
  });
});

describe('preferences', () => {
  it('keeps only known teams and valid values', () => {
    const p = sanitizePrefs({ favorites: [3, 3, 999999, 'x', 22], theme: 'neon', updatedAt: 5 });
    expect(p).toEqual({ favorites: [3, 22], theme: 'auto', updatedAt: 5 });
  });
  it('rejects garbage', () => expect(sanitizePrefs('nope')).toEqual({ favorites: [], theme: 'auto', updatedAt: 0 }));
  it('caps a future timestamp (a wrong clock cannot win forever)', () =>
    expect(sanitizePrefs({ updatedAt: Date.now() + 1e10 }).updatedAt).toBeLessThanOrEqual(Date.now() + 60_000));
  it('sync codes: 8 readable characters, typed with or without dash and case', () => {
    const c = newSyncCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    expect(isSyncCode(c)).toBe(true);
    expect(c).not.toMatch(/[01OIL]/);
    expect(normalizeSyncCode(formatSyncCode(c).toLowerCase())).toBe(c);
  });
  it('user ids must be random UUIDs', () => {
    expect(isUserId(crypto.randomUUID())).toBe(true);
    expect(isUserId("1' OR 1=1")).toBe(false);
  });
});

describe('sport1 article preview', () => {
  it('takes the first real paragraphs only, capped', async () => {
    const { parseSport1Opening } = await import('../functions/_lib/sources/sport1');
    const long = 'מילה '.repeat(150);
    const html = '<figure><p>כיתוב</p></figure><p>פסקה ראשונה עם מספיק טקסט כדי להיחשב.</p><p>&nbsp;</p>'
      + '<p>פסקה <strong>שנייה</strong> עם מספיק טקסט גם היא.</p><p>' + long + '</p><p>' + long + '</p>';
    const out = parseSport1Opening({ content: { rendered: html } });
    expect(out[0]).toBe('פסקה ראשונה עם מספיק טקסט כדי להיחשב.');
    expect(out[1]).toBe('פסקה שנייה עם מספיק טקסט גם היא.');
    expect(out.join('').length).toBeLessThanOrEqual(900);
    expect(out.length).toBeLessThanOrEqual(3);
  });
  it('rejects a bad response', async () => {
    const { parseSport1Opening } = await import('../functions/_lib/sources/sport1');
    expect(() => parseSport1Opening({})).toThrow();
  });
});

describe('team matches and form', () => {
  const raw = [
    { id: 1, date: '2026-12-12T19:00:00', leagueId: 1, leagueName: 'ליגת העל Winner', homeTeam: { id: 3, name: 'מכבי ת"א' }, awayTeam: { id: 9, name: 'יריבה' }, score: '2 - 0', isStarted: true },
    { id: 2, date: '2026-12-01T20:00:00', leagueId: 699, leagueName: 'גביע המדינה', homeTeam: { id: 9, name: 'יריבה' }, awayTeam: { id: 3, name: 'מכבי ת"א' }, score: '1 - 3', isStarted: true },
    { id: 3, date: '2026-11-20T20:00:00', leagueId: 1, homeTeam: { id: 3, name: 'מכבי ת"א' }, awayTeam: { id: 9, name: 'יריבה' }, score: '1 - 1', penaltyScore: '4 - 3', isStarted: true },
    { id: 4, date: '2026-11-10T20:00:00', leagueId: 1, homeTeam: { id: 3, name: 'מכבי ת"א' }, awayTeam: { id: 9, name: 'יריבה' }, score: '0 - 1', isStarted: true },
    { id: 5, date: '2026-12-21T20:30:00', leagueId: 1, homeTeam: { id: 9, name: 'יריבה' }, awayTeam: { id: 3, name: 'מכבי ת"א' }, score: null, isStarted: false },
  ];
  it('parses score as home-away, Jerusalem time, our leagues have a page', async () => {
    const { parseTeamMatches } = await import('../functions/_lib/sources/one-team');
    const ms = parseTeamMatches(raw as never);
    expect(ms[0].kickoff).toBe('2026-12-12T17:00:00.000Z');
    expect(ms[0].competition).toBe('ליגת העל');
    expect([ms[1].home.score, ms[1].away.score]).toEqual([1, 3]);
    expect(ms[0].hasPage).toBe(true);
    expect(ms[1].hasPage).toBe(true); // State Cup: covered since the cups were added
    expect(ms[4].home.score).toBeNull();
  });
  it('form: from the team view, oldest first, shoot-out counts as draw', async () => {
    const { parseTeamMatches } = await import('../functions/_lib/sources/one-team');
    const { form } = await import('../shared/form');
    const recent = parseTeamMatches(raw.slice(0, 4) as never); // newest first, like the API result
    expect(form(recent, 3)).toEqual(['L', 'D', 'W', 'W']);
    expect(form(recent, 9)).toEqual(['W', 'D', 'L', 'L']);
  });
});

describe('league leaderboards', () => {
  it('reads ONE statistics, drops bad rows, tolerates missing data', async () => {
    const { parseOneLeague } = await import('../functions/_lib/sources/one-league');
    const base = { info: { id: '1', name: 'x' }, standing: [], matches: {} };
    const l = parseOneLeague({ ...base, statistics: { topScorers: [
      { id: 1, name: 'דור פרץ', teamName: 'מכבי ת"א', count: 12 }, { id: 2, name: '', count: 3 }, { id: 3, name: 'ב', count: 0 },
    ] } } as never, 'isr');
    expect(l.scorers).toEqual([{ playerId: 1, name: 'דור פרץ', team: 'מכבי ת"א', teamLogo: null, photo: null, count: 12 }]);
    expect(l.assists).toEqual([]);
    expect(parseOneLeague(base as never, 'isr').scorers).toEqual([]);
  });
});

describe('calendar', () => {
  it('team ids: known only, unique, sorted, capped', async () => {
    const { parseTeamIds } = await import('../functions/_lib/ics');
    expect(parseTeamIds('22,3,3,999999,abc')).toEqual([3, 22]);
    expect(parseTeamIds(null)).toEqual([]);
  });
  it('writes valid events: UTC times, escaped text, folded lines, CRLF', async () => {
    const { buildIcs } = await import('../functions/_lib/ics');
    const m = { id: 7, kickoff: '2026-12-12T17:00:00.000Z', competition: 'ליגת העל', hasPage: true, live: false, penalties: null,
      home: { id: 3, name: 'מכבי ת"א', logo: null, score: 2 }, away: { id: 9, name: 'א, ב; ג', logo: null, score: 0 } };
    const ics = buildIcs([m], { name: 'משחקי מכבי', siteUrl: 'https://x.dev', now: Date.UTC(2026, 11, 1) });
    expect(ics).toContain('DTSTART:20261212T170000Z\r\n');
    expect(ics).toContain('DTEND:20261212T190000Z\r\n');
    expect(ics).toContain('UID:one-match-7@boti-sports');
    expect(ics).toContain('א\\, ב\; ג 2-0');
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });
});

describe('broadcasts: only my teams', () => {
  it('matches team names as ONE writes them in broadcast titles', async () => {
    const { mentionsAnyTeam, TEAMS } = await import('../shared/teams');
    const mine = TEAMS.filter((t) => t.id === 3 || t.id === 22); // מכבי ת"א, הפועל ב"ש
    expect(mentionsAnyTeam('ליגת העל: מכבי תל אביב - הפועל ירושלים', mine)).toBe(true);
    expect(mentionsAnyTeam('ליגת העל: הפועל באר שבע - בני סכנין', mine)).toBe(true);
    expect(mentionsAnyTeam('פרמייר ליג: ארסנל - צ\'לסי', mine)).toBe(false);
  });
});

describe('Walla TV', () => {
  it('reads match broadcasts, skips other sports and short recaps', async () => {
    const { parseWalla } = await import('../functions/_lib/sources/walla');
    const items = parseWalla(fx('walla-2026-12-14.html'));
    expect(items.length).toBeGreaterThan(20);
    expect(items.every((b) => b.football && isIso(b.start) && b.event.includes(' - '))).toBe(true);
    const haifa = items.find((b) => b.event === 'הפועל חיפה - הפועל באר שבע' && b.start.startsWith('2026-12-14T17:40'))!;
    expect(haifa.channel.name).toBe('ספורט 2');
    expect(haifa.competition).toBe('ליגת ווינר');
    expect(items.some((b) => b.event.includes('יובנטוס') && b.event.includes('באר שבע'))).toBe(false); // 15-min recap
    expect(items.some((b) => /בולס|רוקטס/.test(b.event))).toBe(false); // NBA
    expect(items.some((b) => b.channel.name === 'ספורט 3')).toBe(true); // "SPORT 3 HD" renamed
  });
  it('drops broadcasts of an older round of the same competition', async () => {
    const { dropOldRounds } = await import('../functions/_lib/sources/walla');
    const w = (event: string, competition: string, round?: number) =>
      ({ id: 0, title: event, competition, event, start: '2026-12-13T10:00:00.000Z', day: '2026-12-13', channel: { name: 'ONE 2', logo: null }, football: true, round });
    const out = dropOldRounds([w('א - ב', 'ליגה איטלקית', 15), w('ג - ד', 'ליגה איטלקית', 14), w('ה - ו', 'ליגה דנית', 17), w('ז - ח', 'ליגה איטלקית')]);
    expect(out.map((b) => b.event)).toEqual(['א - ב', 'ה - ו', 'ז - ח']);
    expect('round' in out[0]).toBe(false);
  });
  it('event and competition text', async () => {
    const { wallaEvent, wallaCompetition } = await import('../functions/_lib/sources/walla');
    expect(wallaEvent('כדורגל. ליברפול - לידס, הליגה האנגלית, מחזור 15.')).toBe('ליברפול - לידס');
    expect(wallaEvent('ליגה ספרדית 2026/27, מחזור 16: מלאגה מארחת את ברצלונה.')).toBe('מלאגה - ברצלונה');
    expect(wallaEvent('כדורגל. בית"ר ירושלים נגד הפועל תל אביב, ליגת ווינר.')).toBe('בית"ר ירושלים - הפועל תל אביב');
    expect(wallaEvent('כדורגל. מגזין ליגת האלופות, עונת 2026/27')).toBeNull();
    expect(wallaCompetition('ל. אנגלית 26/27')).toBe('ליגה אנגלית');
    expect(wallaCompetition('ל. איטלקית 2026/27')).toBe('ליגה איטלקית');
  });
});

describe('merging TV schedules', () => {
  const b = (start: string, channel: string, event: string, competition = '') => ({
    id: 0, title: event, competition, event, start, day: start.slice(0, 10), channel: { name: channel, logo: null as string | null }, football: true,
  });
  it('first airings only: replays dropped, a simultaneous second channel kept', async () => {
    const { firstAirings } = await import('../functions/_lib/tv');
    const out = firstAirings([
      b('2026-12-13T14:00:00Z', 'ספורט 1', "ארסנל - בורנמות'"),
      b('2026-12-13T14:05:00Z', 'ספורט 4', 'ארסנל - בורנמות'),
      b('2026-12-13T20:00:00Z', 'ספורט 2', 'ארסנל - בורנמות'),
      b('2026-12-14T06:00:00Z', 'ספורט 2', 'ארסנל - בורנמות'),
    ]);
    expect(out.map((x) => x.channel.name)).toEqual(['ספורט 1', 'ספורט 4']);
  });
  it('base wins; a twin lends its competition; extras only on channels the base lacks', async () => {
    const { mergeSchedules } = await import('../functions/_lib/tv');
    const base = [
      { ...b('2026-12-14T18:00:00Z', 'ספורט 2', 'הפועל חיפה - הפועל באר שבע'), channel: { name: 'ספורט 2', logo: 'https://x/s2.png' } },
      b('2026-12-14T20:00:00Z', 'ספורט 1', 'האל - טוטנהאם'),
      b('2026-12-13T15:15:00Z', 'ONE', 'דפורטיבו לה קורוניה - אתלטיק בילבאו'),
    ];
    const extra = [
      b('2026-12-14T17:40:00Z', 'ספורט 2', 'הפועל חיפה - הפועל באר שבע', 'ליגת ווינר'),
      b('2026-12-14T19:45:00Z', 'ספורט 4', 'האל סיטי - טוטנהאם', 'צמפיונשיפ'),
      b('2026-12-13T15:09:00Z', 'ONE', 'דפורטיבו אה קורוניה - אתלטיק בילבאו', 'ליגה ספרדית'),
      b('2026-12-14T19:00:00Z', 'ספורט 2', 'נאפולי - מילאן', 'ליגה איטלקית'), // replay on a base channel
      b('2026-12-14T19:00:00Z', 'ONE 2', 'מידטיילנד - סילקבורג', 'ליגה דנית'), // channel the base lacks
      b('2026-12-13T16:55:00Z', 'ONE', 'אייאקס - קמבור', 'ליגה הולנדית'), // same channel and slot as below
    ];
    base.push(b('2026-12-13T17:00:00Z', 'ONE', 'איאקס - קאמבור'));
    const out = mergeSchedules(base, extra);
    expect(out.map((x) => x.event)).not.toContain('נאפולי - מילאן');
    expect(out.find((x) => x.event === 'מידטיילנד - סילקבורג')?.channel.name).toBe('ONE 2');
    expect(out.find((x) => x.event === 'איאקס - קאמבור')!.competition).toBe('ליגה הולנדית');
    expect(out).toHaveLength(5);
    expect(out.find((x) => x.event.startsWith('הפועל חיפה'))!.competition).toBe('ליגת ווינר');
    expect(out.find((x) => x.event.startsWith('האל'))!.channel.name).toBe('ספורט 1');
    expect(base[0].competition).toBe(''); // inputs untouched
  });
});

describe('today date parameter', async () => {
  const { pickDay } = await import('../functions/api/today');
  it('accepts days in range, falls back to today otherwise', () => {
    expect(pickDay(null, '2026-12-13')).toBe('2026-12-13');
    expect(pickDay('2026-12-10', '2026-12-13')).toBe('2026-12-10');
    expect(pickDay('2026-12-20', '2026-12-13')).toBe('2026-12-20');
    expect(pickDay('2026-12-09', '2026-12-13')).toBe('2026-12-13');
    expect(pickDay('2026-12-21', '2026-12-13')).toBe('2026-12-13');
    expect(pickDay('junk', '2026-12-13')).toBe('2026-12-13');
  });
});

import { describe, expect, it } from 'vitest';
import type { Match, MatchEvent } from '../shared/types';
import { DEFAULT_PUSH_OPTS } from '../shared/push';
import { lineupNotes, liveNotes, needsDetail, reminders, scoreLine, snapshot, type Recipient } from '../workers/notifier/src/plan';

const K = Date.parse('2026-12-15T18:00:00Z'); // kickoff 20:00 Jerusalem
const match = (o: Partial<Match> = {}): Match => ({
  id: 7, league: 'isr', round: 'מחזור 15', kickoff: new Date(K).toISOString(), status: 'pre', minute: null,
  home: { id: 3, name: 'מכבי תל אביב', short: 'מכבי ת"א', logo: null, score: null },
  away: { id: 9, name: 'הפועל באר שבע', short: 'הפועל ב"ש', logo: null, score: null },
  channels: [{ name: 'ספורט 5', logo: null }], ...o,
});
const fan = (o: Partial<Recipient> = {}): Recipient => ({ id: 'a1', opts: { ...DEFAULT_PUSH_OPTS }, favorites: new Set([3]), ...o });
const ev = (type: MatchEvent['type'], team: 'home' | 'away', player: string, minute = "10'"): MatchEvent => ({ type, team, player, minute, playerIn: null });

describe('notifier', () => {
  it('reminds once the time before kickoff is within the chosen minutes', () => {
    const r = [fan(), fan({ id: 'b2', opts: { ...DEFAULT_PUSH_OPTS, remind: 15 } }), fan({ id: 'c3', favorites: new Set([1]) })];
    const at = reminders([match()], r, K - 44 * 60_000);
    expect(at.map((o) => o.key)).toEqual(['r:7:a1']);
    expect(at[0].msg.title).toBe("⏰ מכבי ת\"א - הפועל ב\"ש בעוד 44 דק'");
    expect(at[0].msg.body).toBe('ליגת העל · 20:00 · 📺 ספורט 5');
    expect(reminders([match()], r, K - 46 * 60_000)).toEqual([]);
    expect(reminders([match()], [fan({ opts: { ...DEFAULT_PUSH_OPTS, remind: 0 } })], K - 60_000)).toEqual([]);
    expect(reminders([match()], r, K + 1000)).toEqual([]);
  });

  it('writes the score so the home score sits next to the home team (RTL)', () => {
    expect(scoreLine(match(), 2, 1)).toBe('מכבי ת"א 1-2 הפועל ב"ש');
  });

  it('asks for match details around kickoff and while in play only', () => {
    expect(needsDetail(match(), K - 3 * 3600_000, null)).toBe(false);
    expect(needsDetail(match(), K - 60 * 60_000, null)).toBe(true);
    expect(needsDetail(match({ status: 'live' }), K + 50 * 60_000, null)).toBe(true);
    expect(needsDetail(match({ status: 'post' }), K + 2 * 3600_000, null)).toBe(false);
    expect(needsDetail(match({ status: 'post' }), K + 2 * 3600_000, snapshot('live', 1, 0, []))).toBe(true);
  });

  it('announces lineups only to fans who want them', () => {
    const out = lineupNotes(match(), true, [fan(), fan({ id: 'x', opts: { ...DEFAULT_PUSH_OPTS, lineup: false } })], K - 50 * 60_000);
    expect(out.map((o) => o.key)).toEqual(['l:7:a1']);
    expect(lineupNotes(match(), false, [fan()], K - 50 * 60_000)).toEqual([]);
  });

  it('first sight is a baseline; then goals, red cards and the final whistle', () => {
    const r = [fan()];
    const m = match({ status: 'live' });
    expect(liveNotes(m, null, snapshot('live', 1, 0, []), [], r)).toEqual([]);

    const e1 = [ev('goal', 'home', 'דור פרץ', "23'")];
    const goal = liveNotes(m, snapshot('live', 0, 0, []), snapshot('live', 1, 0, e1), e1, r);
    expect(goal.map((o) => o.msg.title)).toEqual(['⚽ גול למכבי ת"א!']);
    expect(goal[0].msg.body).toBe("מכבי ת\"א 0-1 הפועל ב\"ש · דור פרץ 23'");

    // Score up before the event list catches up: a goal without the scorer's name.
    const lag = liveNotes(m, snapshot('live', 1, 0, e1), snapshot('live', 1, 1, e1), e1, r);
    expect(lag[0].msg).toMatchObject({ title: '⚽ גול להפועל ב"ש!', body: 'מכבי ת"א 1-1 הפועל ב"ש' });

    // Goal taken back (VAR): nothing.
    expect(liveNotes(m, snapshot('live', 1, 1, e1), snapshot('live', 1, 0, e1), e1, r)).toEqual([]);

    const e2 = [...e1, ev('red', 'away', 'מיגל ויטור', "61'")];
    const red = liveNotes(m, snapshot('live', 1, 0, e1), snapshot('live', 1, 0, e2), e2, r);
    expect(red[0].msg).toMatchObject({ title: '🟥 כרטיס אדום להפועל ב"ש', body: "מיגל ויטור 61' · מכבי ת\"א 0-1 הפועל ב\"ש" });

    const fin = liveNotes(m, snapshot('live', 1, 0, e2), snapshot('post', 1, 0, e2), e2, r);
    expect(fin.map((o) => o.msg.title)).toEqual(['🏁 סיום']);
    // Switched off by this device: nothing.
    expect(liveNotes(m, snapshot('live', 1, 0, e2), snapshot('post', 1, 0, e2), e2, [fan({ opts: { ...DEFAULT_PUSH_OPTS, final: false } })])).toEqual([]);
    // Not a fan of either team: nothing.
    expect(liveNotes(m, snapshot('live', 0, 0, []), snapshot('live', 1, 0, e1), e1, [fan({ favorites: new Set([1]) })])).toEqual([]);
  });
});

describe('news notifications', async () => {
  const { newsNotes, sameStory, isQuietHour } = await import('../workers/notifier/src/plan');
  const NOON = Date.parse('2026-12-15T10:00:00Z'); // 12:00 Jerusalem
  const item = (id: string, title: string, minsAgo: number, summary = '') => ({ id, title, summary, publishedAt: new Date(NOON - minsAgo * 60_000).toISOString() });
  const r = (o: Partial<Recipient> = {}) => ({ ...fan(o), since: 0 });

  it('sends new articles naming my team, once per story, not old ones', () => {
    const items = [
      item('one:1', 'דור פרץ הוביל את מכבי ת"א לניצחון', 20),
      item('sport1:9', 'דור פרץ הוביל את מכבי תל אביב לניצחון', 10), // same story, other site
      item('one:2', 'הפועל חיפה הודיעה על מאמן חדש', 5),
      item('one:3', 'מכבי ת"א: עוד פרטים על החוזה', 200), // too old
    ];
    const out = newsNotes(items, [r()], [], NOON);
    expect(out.map((o) => o.key)).toEqual(['n:one:1:a1']);
    expect(out[0].msg).toMatchObject({ title: '📰 מכבי ת"א', body: 'דור פרץ הוביל את מכבי ת"א לניצחון', url: '/?news=one%3A1#news' });
  });

  it('respects the daily cap, quiet hours, the option and the subscription time', () => {
    const items = [item('x:1', 'מכבי ת"א ניצחה', 5)];
    const sent = Array.from({ length: 6 }, (_, i) => ({ rid: 'a1', title: `כתבה ${i}`, at: NOON - i * 3600_000 }));
    expect(newsNotes(items, [r()], sent, NOON)).toEqual([]);
    expect(isQuietHour(Date.parse('2026-12-15T22:30:00Z'))).toBe(true); // 00:30
    expect(isQuietHour(NOON)).toBe(false);
    expect(newsNotes(items, [r()], [], Date.parse('2026-12-15T22:30:00Z'))).toEqual([]);
    expect(newsNotes(items, [r({ opts: { ...DEFAULT_PUSH_OPTS, news: false } })], [], NOON)).toEqual([]);
    expect(newsNotes(items, [{ ...fan(), since: NOON }], [], NOON)).toEqual([]);
  });

  it('an article about another team that names mine as the opponent is not mine', () => {
    const hapoel = { ...fan({ favorites: new Set([5]) }), since: 0 };
    const items = [
      item('one:7', 'אוהדי בית"ר ירושלים סגרו חשבון – ולא עם אוהדי הפועל תל אביב', 10),
      item('one:8', 'הפועל ת"א ניצחה את בית"ר בדרבי', 5),
      item('one:9', 'סערה במגרש', 3, 'בית"ר זועמת אחרי ההפסד להפועל תל אביב'),
    ];
    expect(newsNotes(items, [hapoel], [], NOON).map((o) => o.key)).toEqual(['n:one:8:a1']);
  });

  it('with stories: one notification per story, no trivia, and a short wait for grouping', () => {
    const st = (id: string, importance = 3, kind: 'match' | 'promo' | 'opinion' = 'match') => ({ id, importance, kind });
    const items = [
      { ...item('one:1', 'מכבי ת"א ניצחה בדרבי', 30), story: st('s1') },
      { ...item('ynet:2', 'מכבי ת"א חוגגת: "ערב היסטורי"', 20), story: st('s1') }, // same story
      { ...item('one:3', 'מכבי ת"א: בחרו את שחקן המחזור', 25), story: st('s2', 2, 'promo') }, // promotion
      { ...item('one:4', 'מכבי ת"א: אגדת עבר נזכר', 24), story: st('s3', 1, 'opinion') }, // trivia
      item('one:5', 'מכבי ת"א מחתימה בלם', 5), // not grouped yet: wait
      item('one:6', 'מכבי ת"א: פציעה לקפטן', 40), // not grouped after 15 minutes: send by headline
    ];
    const on = { on: true, sentStories: new Set<string>() };
    expect(newsNotes(items, [r()], [], NOON, on).map((o) => o.key)).toEqual(['n:one:6:a1', 'ns:s1:a1']);
    // The story was sent already: nothing more about it.
    expect(newsNotes(items.slice(0, 2), [r()], [], NOON, { on: true, sentStories: new Set(['s1:a1']) })).toEqual([]);
    // Grouping off (no key / AI down): no waiting, headlines as before.
    expect(newsNotes([item('one:5', 'מכבי ת"א מחתימה בלם', 5)], [r()], [], NOON).map((o) => o.key)).toEqual(['n:one:5:a1']);
  });

  it('tells the same story apart from a different one', () => {
    expect(sameStory('דור פרץ הוביל את מכבי ת"א לניצחון', 'דור פרץ הוביל את מכבי תל אביב לניצחון גדול')).toBe(true);
    expect(sameStory('מכבי ת"א ניצחה את בית"ר', 'מכבי ת"א החתימה שוער חדש')).toBe(false);
  });
});

describe('per-team switches', () => {
  it('a kind switched off for one team is not sent for its matches', () => {
    const muted = fan({ favorites: new Set([3]), opts: { ...DEFAULT_PUSH_OPTS, muted: { '3': ['goals', 'remind'] } } });
    const m = match({ status: 'live' });
    const e1 = [ev('goal', 'home', 'דור פרץ')];
    expect(liveNotes(m, snapshot('live', 0, 0, []), snapshot('live', 1, 0, e1), e1, [muted])).toEqual([]);
    expect(reminders([match()], [muted], K - 10 * 60_000)).toEqual([]);
    // Other kinds still on.
    expect(liveNotes(m, snapshot('live', 1, 0, e1), snapshot('post', 1, 0, e1), e1, [muted]).map((o) => o.msg.title)).toEqual(['🏁 סיום']);
    // Both teams are favourites and only one is switched off: still sent.
    const both = fan({ favorites: new Set([3, 9]), opts: { ...DEFAULT_PUSH_OPTS, muted: { '3': ['goals'] } } });
    expect(liveNotes(m, snapshot('live', 0, 0, []), snapshot('live', 1, 0, e1), e1, [both])).toHaveLength(1);
  });
});

describe('main team of an article', async () => {
  const { mainTeam } = await import('../shared/teams');
  it('is the first team named in the title, else in the summary', () => {
    expect(mainTeam('אוהדי בית"ר ירושלים סגרו חשבון – ולא עם אוהדי הפועל תל אביב')?.id).toBe(2);
    expect(mainTeam('ליברפול גברה על ארסנל')?.id).toBe(64);
    expect(mainTeam('סערה במגרש', 'ארסנל הודיעה על פציעה')?.id).toBe(49);
    expect(mainTeam('מזג האוויר מחר')).toBeNull();
  });
});

describe('morning digest', async () => {
  const { digestNotes } = await import('../workers/notifier/src/plan');
  const at = (hhmm: string) => Date.parse(`2026-12-15T${hhmm}:00+02:00`); // Jerusalem time
  const day = '2026-12-15';

  it('sends once a day from 08:30 until 11:00, only when my team plays', () => {
    expect(digestNotes([match()], [fan()], day, at('08:29'))).toEqual([]);
    expect(digestNotes([match()], [fan()], day, at('11:00'))).toEqual([]);
    const [o] = digestNotes([match()], [fan()], day, at('08:30'));
    expect(o.key).toBe('d:2026-12-15:a1');
    expect(o.msg).toMatchObject({ title: '☀️ היום: מכבי ת"א - הפועל ב"ש', body: 'ליגת העל · 20:00 · 📺 ספורט 5', url: '/?match=7#today' });
    expect(digestNotes([match()], [fan({ favorites: new Set([1]) })], day, at('09:00'))).toEqual([]);
    expect(digestNotes([match()], [fan({ opts: { ...DEFAULT_PUSH_OPTS, digest: false } })], day, at('09:00'))).toEqual([]);
  });

  it('lists several matches by kickoff time', () => {
    const late = match();
    const early = match({ id: 8, kickoff: new Date(K - 3 * 3600_000).toISOString(), channels: [], home: { ...match().away, id: 9 }, away: { ...match().home, id: 4, short: 'בית"ר' } });
    const [o] = digestNotes([late, early], [fan({ favorites: new Set([3, 9]) })], day, at('09:00'));
    expect(o.msg.title).toBe('☀️ היום 2 משחקים של הקבוצות שלך');
    expect(o.msg.body).toBe('17:00 הפועל ב"ש - בית"ר\n20:00 מכבי ת"א - הפועל ב"ש · 📺 ספורט 5');
    expect(o.msg.url).toBe('/#today');
  });
});

describe('match highlights', async () => {
  const { highlightNotes } = await import('../workers/notifier/src/plan');
  const { highlightFor } = await import('../shared/highlights');
  type H = import('../shared/types').Highlight;
  const at = (min: number) => new Date(K + min * 60_000).toISOString();
  const yt: H = { id: 'yt1', source: 'youtube', league: 'isr', title: 'מכבי ת"א - הפועל ב"ש 2-1', published: at(200), teams: [3, 9] };
  const walla: H = { id: 'walla:1', source: 'walla', league: 'isr', title: 'מכבי ת"א ניצחה', published: at(120), teams: [9, 3, 17], video: 'https://x/index.m3u8', url: 'https://w/1' };
  const noVideo: H = { ...walla, id: 'walla:2', video: null };
  const other: H = { ...yt, id: 'yt2', teams: [3, 17] };
  const old: H = { ...yt, id: 'yt3', published: at(-3 * 24 * 60) }; // before kickoff: the previous meeting

  it('finds the match video: the league first, then Walla with a video; same pair, after kickoff', () => {
    expect(highlightFor(match(), [walla, yt, other, old])?.id).toBe('yt1');
    expect(highlightFor(match(), [noVideo, walla, other])?.id).toBe('walla:1');
    expect(highlightFor(match(), [noVideo, other, old])).toBeNull();
  });

  it('tells the fans once the video is up, not at night, not when switched off', () => {
    const fin = match({ status: 'post' });
    const now = K + 230 * 60_000; // 23:50, quiet hours
    const morning = Date.parse('2026-12-16T07:30:00Z'); // 09:30
    const rs = [{ ...fan(), since: 0 }, { ...fan({ id: 'b2', opts: { ...DEFAULT_PUSH_OPTS, highlights: false } }), since: 0 }];
    expect(highlightNotes([fin], [yt], rs, now)).toEqual([]); // quiet hours
    const out = highlightNotes([fin], [yt, walla], rs, morning);
    expect(out.map((o) => o.key)).toEqual(['hl:7:a1']);
    expect(out[0].msg).toMatchObject({ title: '📺 התקציר עלה: מכבי ת"א - הפועל ב"ש', url: '/?match=7#today' });
    expect(highlightNotes([match()], [yt], rs, morning)).toEqual([]); // not finished
  });
});

describe('source alerts', async () => {
  const { sourceAlerts } = await import('../workers/notifier/src/plan');
  const T = Date.parse('2026-12-15T10:00:00Z'); // 12:00 Jerusalem
  const h = (walla: string) => ({ 'walla · highlights': walla, ynet: 'ok (12)', 'notifier (minutes since last run)': 'FAIL: last run 30 min ago' });

  it('reports a source failing for two hours, once, then when it is back', () => {
    let r = sourceAlerts(h('FAIL: timeout'), {}, T);
    expect(r.alerts).toEqual([]);
    expect(r.state).toEqual({ 'walla · highlights': { since: T, told: false } }); // not the notifier itself
    r = sourceAlerts(h('EMPTY'), r.state, T + 90 * 60_000);
    expect(r.alerts).toEqual([]);
    r = sourceAlerts(h('FAIL: timeout'), r.state, T + 120 * 60_000);
    expect(r.alerts).toEqual([{ key: `src:walla · highlights:${T}`, title: '⚠️ מקור לא עובד: walla · highlights', body: 'FAIL: timeout · מאז 12:00' }]);
    r = sourceAlerts(h('FAIL: timeout'), r.state, T + 150 * 60_000);
    expect(r.alerts).toEqual([]);
    r = sourceAlerts(h('ok (14)'), r.state, T + 180 * 60_000);
    expect(r.alerts.map((a) => a.title)).toEqual(['✅ חזר לעבוד: walla · highlights']);
    expect(r.state).toEqual({});
  });

  it('a short failure is forgotten; at night the report waits for the morning', () => {
    let r = sourceAlerts(h('FAIL: x'), {}, T);
    r = sourceAlerts(h('ok (3)'), r.state, T + 30 * 60_000);
    expect(r).toEqual({ state: {}, alerts: [] });
    const night = Date.parse('2026-12-15T22:00:00Z'); // 00:00
    r = sourceAlerts(h('FAIL: x'), {}, night);
    r = sourceAlerts(h('FAIL: x'), r.state, night + 3 * 3600_000); // 03:00
    expect(r.alerts).toEqual([]);
    r = sourceAlerts(h('FAIL: x'), r.state, night + 7.5 * 3600_000); // 07:30
    expect(r.alerts.length).toBe(1);
  });
});

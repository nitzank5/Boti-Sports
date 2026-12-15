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

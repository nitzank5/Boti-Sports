// What to send, decided from plain data (no I/O here, so it is easy to test).
import type { PushMessage, PushOpts } from '../../../shared/push';
import type { Match, MatchEvent } from '../../../shared/types';
import { LEAGUES } from '../../../shared/types';

export const LINEUP_FROM_MS = 90 * 60_000; // ONE posts lineups ~30-60 min before kickoff
const LINEUP_UNTIL_MS = 20 * 60_000;
const IN_PLAY_MS = 3.5 * 3600_000;

export interface Recipient {
  id: string; // short hash of the endpoint
  opts: PushOpts;
  favorites: Set<number>;
}

const follows = (r: Recipient, m: Match) => r.favorites.has(m.home.id) || r.favorites.has(m.away.id);
const fmtTime = (iso: string) =>
  new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
const name = (t: Match['home']) => t.short ?? t.name;
/** "מכבי ת"א 1-2 הפועל ב"ש": in a right-to-left line the home score must sit next to the home team. */
export const scoreLine = (m: Match, h: number | null, a: number | null) => `${name(m.home)} ${a ?? 0}-${h ?? 0} ${name(m.away)}`;
const matchUrl = (m: Match) => `/?match=${m.id}#today`;

export interface Outgoing {
  key: string | null; // de-duplication key in push_sent (null: decided from the saved match state)
  to: Recipient;
  msg: PushMessage;
}

/** Reminders: once per device and match, from `remind` minutes before kickoff. */
export function reminders(matches: Match[], recipients: Recipient[], now: number): Outgoing[] {
  const out: Outgoing[] = [];
  for (const m of matches) {
    if (m.status !== 'pre') continue;
    const left = Date.parse(m.kickoff) - now;
    if (left <= 0) continue;
    for (const r of recipients) {
      if (!r.opts.remind || !follows(r, m) || left > r.opts.remind * 60_000) continue;
      const min = Math.max(1, Math.round(left / 60_000));
      const tv = m.channels.length ? ` · 📺 ${m.channels.map((c) => c.name).join(', ')}` : '';
      out.push({
        key: `r:${m.id}:${r.id}`,
        to: r,
        msg: {
          title: `⏰ ${name(m.home)} - ${name(m.away)} בעוד ${min} דק'`,
          body: `${LEAGUES[m.league].name} · ${fmtTime(m.kickoff)}${tv}`,
          tag: `m${m.id}`,
          url: matchUrl(m),
        },
      });
    }
  }
  return out;
}

/** Matches worth a look at their own page this minute (lineups, or in play). */
export function needsDetail(m: Match, now: number, prev: Snapshot | null): boolean {
  const k = Date.parse(m.kickoff);
  if (k - LINEUP_FROM_MS <= now && now <= k + LINEUP_UNTIL_MS) return true;
  if (m.status === 'live') return true;
  if (now >= k && now - k < IN_PLAY_MS && (m.status === 'pre' || (prev !== null && prev.status !== 'post'))) return true;
  return false;
}

export function lineupNotes(m: Match, hasLineups: boolean, recipients: Recipient[], now: number): Outgoing[] {
  const k = Date.parse(m.kickoff);
  if (!hasLineups || now < k - LINEUP_FROM_MS || now > k + LINEUP_UNTIL_MS) return [];
  return recipients
    .filter((r) => r.opts.lineup && follows(r, m))
    .map((r) => ({
      key: `l:${m.id}:${r.id}`,
      to: r,
      msg: { title: `📋 ההרכבים פורסמו`, body: `${name(m.home)} - ${name(m.away)} · ${fmtTime(m.kickoff)}`, tag: `m${m.id}`, url: matchUrl(m) },
    }));
}

/** What we saw last time, per match (push_state). */
export interface Snapshot {
  status: Match['status'];
  h: number | null;
  a: number | null;
  goals: number; // goal events seen
  reds: number; // red-card events seen
}

const GOAL_TYPES = new Set(['goal', 'penalty', 'own_goal']);
export function snapshot(status: Match['status'], h: number | null, a: number | null, events: MatchEvent[]): Snapshot {
  return { status, h, a, goals: events.filter((e) => GOAL_TYPES.has(e.type)).length, reds: events.filter((e) => e.type === 'red').length };
}

/** Goals, red cards and the final whistle since the last snapshot. First sight sets a baseline only. */
export function liveNotes(m: Match, prev: Snapshot | null, cur: Snapshot, events: MatchEvent[], recipients: Recipient[]): Outgoing[] {
  if (!prev) return [];
  const msgs: { flag: keyof Pick<PushOpts, 'goals' | 'reds' | 'final'>; msg: PushMessage }[] = [];
  const line = scoreLine(m, cur.h, cur.a);
  const sum = (s: Snapshot) => (s.h ?? 0) + (s.a ?? 0);

  if (sum(cur) > sum(prev)) {
    // Who scored: from the score itself (own goals are listed under either side by sources).
    const side = (cur.h ?? 0) > (prev.h ?? 0) ? m.home : m.away;
    const goal = [...events].reverse().find((e) => GOAL_TYPES.has(e.type));
    const who = goal && cur.goals > prev.goals ? ` · ${goal.player}${goal.type === 'own_goal' ? ' (עצמי)' : goal.type === 'penalty' ? ' (פנדל)' : ''} ${goal.minute}` : '';
    msgs.push({ flag: 'goals', msg: { title: `⚽ גול ל${name(side)}!`, body: `${line}${who}`, tag: `m${m.id}`, url: matchUrl(m) } });
  }
  if (cur.reds > prev.reds) {
    const reds = events.filter((e) => e.type === 'red').slice(prev.reds);
    for (const e of reds) {
      const team = e.team === 'home' ? m.home : m.away;
      msgs.push({ flag: 'reds', msg: { title: `🟥 כרטיס אדום ל${name(team)}`, body: `${e.player} ${e.minute} · ${line}`, tag: `m${m.id}-red`, url: matchUrl(m) } });
    }
  }
  if (cur.status === 'post' && prev.status !== 'post') {
    msgs.push({ flag: 'final', msg: { title: '🏁 סיום', body: line, tag: `m${m.id}`, url: matchUrl(m) } });
  }
  const out: Outgoing[] = [];
  for (const r of recipients) {
    if (!follows(r, m)) continue;
    for (const x of msgs) if (r.opts[x.flag]) out.push({ key: null, to: r, msg: x.msg });
  }
  return out;
}

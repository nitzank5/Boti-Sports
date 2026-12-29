// What to send, decided from plain data (no I/O here, so it is easy to test).
import type { PushMessage, PushOpts } from '../../../shared/push';
import type { PushKind } from '../../../shared/push';
import { DIGEST_AT, DIGEST_UNTIL_HOUR, NEWS_PER_DAY, NEWS_QUIET, wantsKind } from '../../../shared/push';
import { mainTeam, norm } from '../../../shared/teams';
import type { Highlight, Match, MatchEvent, StoryKind } from '../../../shared/types';
import { highlightFor } from '../../../shared/highlights';
import { COMPS } from '../../../shared/types';

export const LINEUP_FROM_MS = 90 * 60_000; // ONE posts lineups ~30-60 min before kickoff
const LINEUP_UNTIL_MS = 20 * 60_000;
const IN_PLAY_MS = 3.5 * 3600_000;

export interface Recipient {
  id: string; // short hash of the endpoint
  opts: PushOpts;
  favorites: Set<number>;
}

/** A favourite team of this device plays, and that kind is not switched off for it. */
const wants = (r: Recipient, m: Match, kind: PushKind) =>
  [m.home.id, m.away.id].some((id) => r.favorites.has(id) && wantsKind(r.opts, id, kind));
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
      if (!wants(r, m, 'remind') || left > r.opts.remind * 60_000) continue;
      const min = Math.max(1, Math.round(left / 60_000));
      const tv = m.channels.length ? ` · 📺 ${m.channels.map((c) => c.name).join(', ')}` : '';
      out.push({
        key: `r:${m.id}:${r.id}`,
        to: r,
        msg: {
          title: `⏰ ${name(m.home)} - ${name(m.away)} בעוד ${min} דק'`,
          body: `${COMPS[m.league].name} · ${fmtTime(m.kickoff)}${tv}`,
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
    .filter((r) => wants(r, m, 'lineup'))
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
    for (const x of msgs) if (wants(r, m, x.flag)) out.push({ key: null, to: r, msg: x.msg });
  }
  return out;
}

// ---- News about my teams -----------------------------------------------------

export interface NewsCandidate {
  id: string;
  title: string;
  summary: string;
  publishedAt: string;
  /** The story the site grouped this article into (missing: not grouped yet, or grouping is off). */
  story?: { id: string; importance: number; kind: StoryKind };
}

/** An article not grouped after this long is sent anyway, de-duplicated by headline as before. */
export const STORY_WAIT_MS = 15 * 60_000;

/** A news notification already sent to a device (push_news), for the daily cap and repeats. */
export interface SentNews {
  rid: string;
  title: string;
  at: number;
}

const NEWS_MAX_AGE_MS = 90 * 60_000;

/** Words of a headline, for "same story from another site" checks. */
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length >= 3));
export function sameStory(a: string, b: string): boolean {
  const x = words(a);
  const y = words(b);
  if (x.size === 0 || y.size === 0) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / Math.min(x.size, y.size) >= 0.6;
}

const jerusalemHour = (t: number) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)));
export const isQuietHour = (t: number) => {
  const h = jerusalemHour(t);
  return h >= NEWS_QUIET.from || h < NEWS_QUIET.to;
};

/**
 * New articles (last 90 minutes, published after the device subscribed) that name one of its
 * teams in the headline or summary. Not at night, at most NEWS_PER_DAY a day, and one story once
 * even when several sites report it.
 */
export function newsNotes(
  items: NewsCandidate[],
  recipients: (Recipient & { since: number })[],
  sent: SentNews[],
  now: number,
  grouping = { on: false, sentStories: new Set<string>() }, // sentStories: "<story id>:<device id>"
): (Outgoing & { title: string })[] {
  if (isQuietHour(now)) return [];
  const fresh = items
    .filter((i) => {
      const t = Date.parse(i.publishedAt);
      return t <= now + 5 * 60_000 && now - t <= NEWS_MAX_AGE_MS;
    })
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const out: (Outgoing & { title: string })[] = [];
  for (const r of recipients) {
    if (!r.opts.news || r.favorites.size === 0) continue; // (per-team switches: see `teams` below)
    const mine = sent.filter((s) => s.rid === r.id);
    const titles = mine.filter((s) => now - s.at < 12 * 3600_000).map((s) => s.title);
    const stories = new Set([...grouping.sentStories].filter((k) => k.endsWith(`:${r.id}`)).map((k) => k.slice(0, -r.id.length - 1)));
    let budget = NEWS_PER_DAY - mine.filter((s) => now - s.at < 24 * 3600_000).length;
    for (const i of fresh) {
      if (budget <= 0) break;
      if (Date.parse(i.publishedAt) < r.since) continue;
      const team = mainTeam(i.title, i.summary);
      if (!team || !r.favorites.has(team.id) || !wantsKind(r.opts, team.id, 'news')) continue;
      let key = `n:${i.id}:${r.id}`;
      if (i.story) {
        // One notification per story; promotions and trivia are skipped.
        if (stories.has(i.story.id) || i.story.kind === 'promo' || i.story.importance <= 1) continue;
        stories.add(i.story.id);
        key = `ns:${i.story.id}:${r.id}`;
      } else {
        // Not grouped yet: give the site's grouping a few minutes, then fall back to headlines.
        if (grouping.on && now - Date.parse(i.publishedAt) < STORY_WAIT_MS) continue;
        if (titles.some((t) => t === i.title || sameStory(t, i.title))) continue;
      }
      titles.push(i.title);
      budget--;
      out.push({
        key,
        to: r,
        title: i.title,
        msg: { title: `📰 ${team.name}`, body: i.title, tag: `news-${i.id}`, url: `/?news=${encodeURIComponent(i.id)}#news` },
      });
    }
  }
  return out;
}

const jerusalemClock = (t: number) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t)).split(':').map(Number);
  return h * 60 + m;
};

/**
 * Morning summary, once a day per device: today's matches of its teams, with time and channel.
 * Only on days one of them plays. `today` is the Jerusalem date of `matches` (YYYY-MM-DD).
 */
export function digestNotes(matches: Match[], recipients: Recipient[], today: string, now: number): Outgoing[] {
  const clock = jerusalemClock(now);
  if (clock < DIGEST_AT.hour * 60 + DIGEST_AT.minute || clock >= DIGEST_UNTIL_HOUR * 60) return [];
  const upcoming = matches.filter((m) => m.status !== 'post').sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  const out: Outgoing[] = [];
  for (const r of recipients) {
    if (!r.opts.digest) continue;
    const mine = upcoming.filter((m) => r.favorites.has(m.home.id) || r.favorites.has(m.away.id));
    if (mine.length === 0) continue;
    const tv = (m: Match) => (m.channels.length ? ` · 📺 ${m.channels.map((c) => c.name).join(', ')}` : '');
    const line = (m: Match) => `${fmtTime(m.kickoff)} ${name(m.home)} - ${name(m.away)}${tv(m)}`;
    out.push({
      key: `d:${today}:${r.id}`,
      to: r,
      msg: {
        title: mine.length === 1 ? `☀️ היום: ${name(mine[0].home)} - ${name(mine[0].away)}` : `☀️ היום ${mine.length} משחקים של הקבוצות שלך`,
        body: mine.length === 1 ? `${COMPS[mine[0].league].name} · ${fmtTime(mine[0].kickoff)}${tv(mine[0])}` : mine.map(line).join('\n'),
        tag: `digest-${today}`,
        url: mine.length === 1 ? matchUrl(mine[0]) : '/#today',
      },
    });
  }
  return out;
}

/** Highlights older than this are not announced (a quiet night delays them to the morning). */
export const HIGHLIGHT_MAX_AGE_MS = 12 * 3600_000;

/** "The highlights are up": once per match, for a favourite team's finished match. */
export function highlightNotes(
  matches: Match[],
  items: Highlight[],
  recipients: (Recipient & { since: number })[],
  now: number,
): Outgoing[] {
  if (isQuietHour(now)) return [];
  const out: Outgoing[] = [];
  for (const m of matches) {
    if (m.status !== 'post') continue;
    const h = highlightFor(m, items);
    if (!h || now - Date.parse(h.published) > HIGHLIGHT_MAX_AGE_MS) continue;
    for (const r of recipients) {
      if (!wants(r, m, 'highlights') || Date.parse(h.published) < r.since) continue;
      out.push({
        key: `hl:${m.id}:${r.id}`,
        to: r,
        msg: { title: `📺 התקציר עלה: ${name(m.home)} - ${name(m.away)}`, body: h.title, tag: `hl-${m.id}`, url: matchUrl(m) },
      });
    }
  }
  return out;
}

/** A source that has been failing this long is reported (short failures fix themselves). */
export const SOURCE_DOWN_MS = 2 * 3600_000;

/** Per check of /api/health: since when it fails, and whether that was reported. */
export type SourceState = Record<string, { since: number; told: boolean }>;

/**
 * Compare a /api/health result with the saved state: what to report to the site's owner.
 * A source is "down" after SOURCE_DOWN_MS of failing; "back" once it works again after a report.
 * At night nothing is reported (and stays pending until the morning).
 */
export function sourceAlerts(
  health: Record<string, string>,
  state: SourceState,
  now: number,
): { state: SourceState; alerts: { key: string; title: string; body: string }[] } {
  const next: SourceState = {};
  const alerts: { key: string; title: string; body: string }[] = [];
  const quiet = isQuietHour(now);
  for (const [name, result] of Object.entries(health)) {
    if (name.startsWith('notifier')) continue; // a stopped notifier cannot report itself
    const was = state[name];
    if (result.startsWith('ok')) {
      if (was?.told && !quiet) alerts.push({ key: `srcok:${name}:${was.since}`, title: `✅ חזר לעבוד: ${name}`, body: 'המקור עונה שוב כרגיל' });
      else if (was?.told) next[name] = was; // tell in the morning
      continue;
    }
    const since = was?.since ?? now;
    const told = was?.told ?? false;
    if (!told && now - since >= SOURCE_DOWN_MS && !quiet) {
      alerts.push({ key: `src:${name}:${since}`, title: `⚠️ מקור לא עובד: ${name}`, body: `${result.slice(0, 120)} · מאז ${fmtTime(new Date(since).toISOString())}` });
      next[name] = { since, told: true };
    } else next[name] = { since, told };
  }
  return { state: next, alerts };
}


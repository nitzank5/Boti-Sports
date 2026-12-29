import { useEffect, useRef, useState } from 'react';
import type { CompKey, Match, MatchTeam, TodayResponse, UpcomingResponse } from '../../shared/types';
import { COMP_KEYS, COMPS, DAY_RANGE } from '../../shared/types';
import { useApi } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { openMatch, openSheet } from '../lib/sheets';
import { addYmd, dayChip, fmtCountdown, fmtShortDate, fmtTime, jerusalemYmd } from '../lib/format';
import { usePullToRefresh } from '../lib/pullRefresh';
import { useSwipe } from '../lib/swipe';
import { LoadError, Logo, ScreenHeader, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';
import InstallCard from '../components/InstallCard';

/** Refresh every 30s while a match is live, or should have started but isn't marked live yet. */
function needsRefresh(matches: Match[] | undefined): boolean {
  const now = Date.now();
  return !!matches?.some((m) => m.status === 'live' || (m.status === 'pre' && Date.parse(m.kickoff) <= now));
}

const nameOf = (t: MatchTeam) => t.short ?? t.name;
const DAYS = Array.from({ length: DAY_RANGE.back + DAY_RANGE.ahead + 1 }, (_, i) => i - DAY_RANGE.back);

export default function Today() {
  const favs = useFavorites();
  const today = jerusalemYmd();
  const [day, setDay] = useState(today);
  const isToday = day === today;
  const [refreshMs, setRefreshMs] = useState<number | null>(null);
  const { data: d, error, loading, stored, reload } = useApi<TodayResponse>(
    isToday ? '/api/today' : `/api/today?date=${day}`,
    isToday ? refreshMs : null,
  );
  // "My teams" cards need today's matches plus the next ones.
  const up = useApi<UpcomingResponse>(favs.size > 0 && isToday ? '/api/upcoming' : null);
  useEffect(() => setRefreshMs(needsRefresh(d?.matches) ? 30000 : null), [d]);
  const refresh = () => {
    reload();
    up.reload();
  };
  const pull = usePullToRefresh(refresh);
  // Swipe to the next / previous day, within the days the strip offers.
  const step = (n: number) => {
    const next = addYmd(day, n);
    if (DAYS.some((k) => addYmd(today, k) === next)) setDay(next);
  };
  const swipe = useSwipe<HTMLDivElement>(() => step(1), () => step(-1));

  const isFav = (m: Match) => favs.has(m.home.id) || favs.has(m.away.id);
  // Only matches on Israeli TV, unless channels are unknown (past days, schedule failed or not out yet).
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [day]);
  // A stored copy of another day may show for a moment; never mix days.
  const all = d && (d.date === day || (isToday && !d.date)) ? d.matches : [];
  const filtered = d?.tvAvailable !== false;
  const onTv = filtered ? all.filter((m) => m.channels.length > 0 || isFav(m)) : all;
  const hidden = all.length - onTv.length;
  const visible = showAll ? all : onTv;
  const groups = COMP_KEYS.map((l) => ({ league: l, matches: visible.filter((m) => m.league === l) })).filter((g) => g.matches.length > 0);

  // One card per favorite team: its match today (live / later / finished), else its next match.
  const cards: { teamId: number; match: Match }[] = [];
  if (isToday && d && d.date === today) {
    const future = (up.data?.matches ?? []).filter((m) => jerusalemYmd(new Date(m.kickoff)) > today);
    const playing = (id: number) => (m: Match) => m.home.id === id || m.away.id === id;
    for (const id of favs) {
      const m = all.find(playing(id)) ?? future.find(playing(id));
      // Two favorites playing each other: one card for that match.
      if (m && !cards.some((c) => c.match.id === m.id)) cards.push({ teamId: id, match: m });
    }
    const rank = (m: Match) => (m.status === 'live' ? 0 : m.status === 'pre' ? 1 : 2);
    cards.sort((a, b) => rank(a.match) - rank(b.match) || a.match.kickoff.localeCompare(b.match.kickoff));
  }

  return (
    <>
      <PullIndicator pull={pull} busy={loading} />
      <ScreenHeader
        title={isToday ? 'משחקים' : dayTitle(day, today)}
        right={
          <div className="flex items-center gap-3">
            <UpdatedAgo iso={d?.updatedAt} loading={loading} error={error} onRefresh={refresh} />
            <button
              type="button"
              onClick={() => openSheet({ kind: 'favorites' })}
              aria-label={favs.size > 0 ? `הקבוצות שלי (${favs.size})` : 'בחירת קבוצות'}
              className={`flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-white text-sm font-medium shadow-sm ${favs.size > 0 ? 'w-9' : 'px-3'}`}
            >
              {favs.size > 0 ? '⭐' : '⭐ בחירת קבוצות'}
            </button>
          </div>
        }
      />
      <DateStrip day={day} today={today} onPick={setDay} />
      {isToday && <InstallCard />}

      <div ref={swipe} className="min-h-[60vh]">

      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : d?.sources} />

      {cards.length > 0 && (
        <section className="mb-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-700">⭐ הקבוצות שלי</h2>
            <button type="button" onClick={() => openSheet({ kind: 'favorites' })} className="text-xs font-medium text-brand-700">
              עריכה
            </button>
          </div>
          <div className="-mx-3 flex snap-x snap-mandatory gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
            {cards.map((c) => <TeamCard key={c.teamId} teamId={c.teamId} m={c.match} single={cards.length === 1} />)}
          </div>
        </section>
      )}

      {all.length === 0 && (!d || d.date !== day) && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={4} />)}
      {d && d.date === day && visible.length === 0 && (
        <div className="mb-4 rounded-xl bg-white px-3 py-4 text-center text-sm text-slate-500 shadow-sm">
          {all.length === 0
            ? `אין ${isToday ? 'היום' : 'ביום הזה'} משחקים בליגת העל, בפרמייר ליג או בליגת האלופות`
            : `אין ${isToday ? 'היום' : 'ביום הזה'} משחקים בשידור בישראל`}
        </div>
      )}

      {groups.map((g) => (
        <LeagueGroup key={g.league} league={g.league} matches={g.matches} isFav={isFav} favs={favs} tv={filtered} />
      ))}

      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mb-4 w-full py-2 text-center text-xs text-slate-500 underline"
        >
          {showAll ? 'הסתר משחקים ללא שידור בישראל' : `עוד ${hidden} משחקים ללא שידור בישראל`}
        </button>
      )}
      {d && d.date === day && !filtered && all.length > 0 && day > today && (
        <p className="mb-4 text-center text-xs text-slate-400">לוח השידורים ליום הזה עוד לא פורסם</p>
      )}
      </div>
    </>
  );
}

function dayTitle(day: string, today: string): string {
  const c = dayChip(day, today);
  return c.top === 'אתמול' || c.top === 'מחר' ? c.top : `${c.top} ${c.bottom}`;
}

function DateStrip({ day, today, onPick }: { day: string; today: string; onPick: (d: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  // League headers stick right under the strip: publish its height (it grows with the font size).
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty('--strip-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Start with today in view (the strip opens on "today", not on the oldest day).
  useEffect(() => {
    ref.current?.querySelector('[aria-current="date"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [day]);
  return (
    <div ref={bar} style={{ top: 'env(safe-area-inset-top)' }} className="sticky z-10 -mx-3 mb-3 bg-page px-3 py-1.5">
      <div ref={ref} className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]" role="tablist" aria-label="בחירת יום">
        {DAYS.map((n) => {
          const ymd = addYmd(today, n);
          const c = dayChip(ymd, today);
          const on = ymd === day;
          return (
            <button
              key={ymd}
              type="button"
              role="tab"
              aria-selected={on}
              aria-current={on ? 'date' : undefined}
              onClick={() => onPick(ymd)}
              className={`flex min-w-[3.25rem] shrink-0 flex-col items-center rounded-xl px-2 py-1 leading-tight ${
                on ? 'bg-brand-600 text-[#fff] shadow-sm' : 'bg-white text-slate-600 shadow-sm'
              }`}
            >
              <span className="text-xs font-bold">{c.top}</span>
              <span className={`tabular text-[0.6875rem] ${on ? 'opacity-90' : 'text-slate-400'}`}>{c.bottom}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The date strip is sticky above; league headers stick just below it. */
const UNDER_STRIP = { top: 'calc(env(safe-area-inset-top) + var(--strip-h, 3.5rem) - 1px)' };

function LeagueGroup({ league, matches, isFav, favs, tv }: { league: CompKey; matches: Match[]; isFav: (m: Match) => boolean; favs: Set<number>; tv: boolean }) {
  const rounds = [...new Set(matches.map((m) => m.round).filter(Boolean))];
  return (
    <section className="mb-4">
      <h2 style={UNDER_STRIP} className="sticky z-[5] -mx-3 flex items-baseline gap-2 bg-page px-4 py-1.5">
        <span className="text-sm font-extrabold">{COMPS[league].name}</span>
        {rounds.length === 1 && <span className="text-xs text-slate-500">{rounds[0]}</span>}
      </h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
        {matches.map((m) => <MatchRow key={m.id} m={m} fav={isFav(m)} favs={favs} tv={tv} />)}
      </ul>
    </section>
  );
}

function LiveDot() {
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-live-500 opacity-60" />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-live-600" />
    </span>
  );
}

function Status({ m }: { m: Match }) {
  if (m.status === 'live') {
    return (
      <span className="flex flex-col items-center gap-0.5 text-live-600">
        <LiveDot />
        <span dir="ltr" className="tabular text-xs font-bold">{m.minute ?? 'חי'}</span>
      </span>
    );
  }
  if (m.status === 'post') return <span className="text-xs font-medium text-slate-500">סיום</span>;
  return <span className="tabular text-sm font-bold">{fmtTime(m.kickoff)}</span>;
}

/** Two stacked lines (home over away), status on the right, channel on the left. */
function MatchRow({ m, fav, favs, tv }: { m: Match; fav: boolean; favs: Set<number>; tv: boolean }) {
  const live = m.status === 'live';
  const winner = m.status === 'post' && m.home.score !== null && m.away.score !== null ? Math.sign(m.home.score - m.away.score) : 0;
  return (
    <li
      role="button"
      tabIndex={0}
      onClick={() => openMatch(m.id)}
      onKeyDown={(e) => e.key === 'Enter' && openMatch(m.id)}
      aria-label={`${m.home.name} - ${m.away.name}`}
      className={`flex cursor-pointer items-center gap-2 py-2 ps-2 pe-3 active:opacity-60 ${fav ? 'bg-amber-50' : ''}`}
    >
      <div className="flex w-11 shrink-0 justify-center">
        <Status m={m} />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Side t={m.home} star={favs.has(m.home.id)} strong={winner === 1} live={live} />
        <Side t={m.away} star={favs.has(m.away.id)} strong={winner === -1} live={live} />
      </div>
      {tv && <div className="flex w-[4.5rem] shrink-0 flex-col items-end gap-0.5 border-s border-slate-100 ps-2">
        {m.channels.length > 0 ? (
          m.channels.slice(0, 2).map((c) => (
            <span key={c.name} className="max-w-full truncate text-[0.6875rem] font-medium text-slate-600">
              {c.name}
            </span>
          ))
        ) : (
          <span className="text-[0.6875rem] text-slate-400">—</span>
        )}
      </div>}
    </li>
  );
}

function Side({ t, star, strong, live }: { t: MatchTeam; star: boolean; strong: boolean; live: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Logo src={t.logo} size={18} />
      <span className={`min-w-0 flex-1 truncate text-[0.9375rem] ${strong ? 'font-bold' : 'font-medium'}`}>
        {nameOf(t)}
        {star && <span className="ms-1 text-xs">⭐</span>}
      </span>
      {t.score !== null && (
        <span className={`tabular w-5 text-center text-[0.9375rem] font-extrabold ${live ? 'text-live-600' : ''}`}>{t.score}</span>
      )}
    </div>
  );
}

function TeamCard({ teamId, m, single }: { teamId: number; m: Match; single: boolean }) {
  const home = m.home.id === teamId;
  const me = home ? m.home : m.away;
  const opp = home ? m.away : m.home;
  const live = m.status === 'live';
  const today = jerusalemYmd() === jerusalemYmd(new Date(m.kickoff));
  const countdown = m.status === 'pre' ? fmtCountdown(m.kickoff) : null;
  const myScore = me.score;
  const oppScore = opp.score;
  const hasScore = myScore !== null && oppScore !== null && m.status !== 'pre';
  return (
    <button
      type="button"
      onClick={() => openMatch(m.id)}
      className={`flex shrink-0 snap-start flex-col gap-2 rounded-2xl bg-white p-3 text-right shadow-sm ${
        single ? 'w-full' : 'w-[78%] max-w-80'
      } ${live ? 'ring-1 ring-live-500/40' : ''}`}
    >
      <div className="flex w-full items-center gap-2">
        <Logo src={me.logo} size={30} />
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold">{nameOf(me)}</div>
          <div className="truncate text-xs text-slate-500">
            {home ? 'בבית' : 'בחוץ'} נגד {nameOf(opp)}
          </div>
        </div>
        <Logo src={opp.logo} size={22} />
      </div>
      <div className="flex w-full items-end justify-between gap-2">
        <div>
          {live ? (
            <div className="flex items-center gap-1.5 text-live-600">
              <LiveDot />
              <span dir="ltr" className="tabular text-sm font-bold">{m.minute ?? 'חי'}</span>
            </div>
          ) : m.status === 'post' ? (
            <div className="text-sm font-medium text-slate-500">הסתיים</div>
          ) : (
            <>
              <div className="tabular text-sm font-bold">
                {today ? 'היום' : fmtShortDate(m.kickoff)} · {fmtTime(m.kickoff)}
              </div>
              {countdown && <div className="text-xs font-medium text-brand-700">{countdown}</div>}
            </>
          )}
          <div className="mt-0.5 truncate text-xs text-slate-500">
            {m.channels.length > 0 ? `📺 ${m.channels.map((c) => c.name).join(' · ')}` : 'ערוץ טרם פורסם'}
          </div>
        </div>
        {hasScore && (
          // Own score first (right, in RTL).
          <div dir="ltr" className={`tabular text-2xl font-extrabold ${live ? 'text-live-600' : ''}`}>
            {oppScore}-{myScore}
          </div>
        )}
      </div>
    </button>
  );
}

function PullIndicator({ pull, busy }: { pull: number; busy: boolean }) {
  if (pull === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex justify-center" style={{ paddingTop: `calc(env(safe-area-inset-top) + ${pull * 2.5}rem)` }}>
      <span
        className={`flex h-8 w-8 items-center justify-center rounded-full bg-white text-brand-700 shadow ${busy ? 'animate-spin' : ''}`}
        style={{ transform: `rotate(${pull * 270}deg)`, opacity: pull }}
      >
        ↻
      </span>
    </div>
  );
}

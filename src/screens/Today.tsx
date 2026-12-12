import { useEffect, useState } from 'react';
import type { Match, TodayResponse, UpcomingResponse } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { useApi } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { openMatch, openSheet } from '../lib/sheets';
import { fmtDay, fmtTime, jerusalemYmd } from '../lib/format';
import { LoadError, Logo, ScreenHeader, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

/** Refresh every 30s while a match is live, or should have started but isn't marked live yet. */
function needsRefresh(matches: Match[] | undefined): boolean {
  const now = Date.now();
  return !!matches?.some((m) => m.status === 'live' || (m.status === 'pre' && Date.parse(m.kickoff) <= now));
}

export default function Today() {
  const favs = useFavorites();
  const [refreshMs, setRefreshMs] = useState<number | null>(null);
  const { data: d, error, loading, stored, reload } = useApi<TodayResponse>('/api/today', refreshMs);
  // Only needed for "next match of my teams".
  const up = useApi<UpcomingResponse>(favs.size > 0 ? '/api/upcoming' : null);
  useEffect(() => setRefreshMs(needsRefresh(d?.matches) ? 30000 : null), [d]);

  const isFav = (m: Match) => favs.has(m.home.id) || favs.has(m.away.id);
  const favFirst = (a: Match, b: Match) => Number(isFav(b)) - Number(isFav(a)) || a.kickoff.localeCompare(b.kickoff);
  // Only matches on Israeli TV. If the TV schedule failed to load, show everything instead of nothing.
  const [showAll, setShowAll] = useState(false);
  const all = d?.matches ?? [];
  const onTv = d?.tvAvailable === false ? all : all.filter((m) => m.channels.length > 0);
  const hidden = all.length - onTv.length;
  const visible = showAll ? all : onTv;
  const liveMatches = visible.filter((m) => m.status === 'live').sort(favFirst);
  const rest = visible.filter((m) => m.status !== 'live').sort(favFirst);

  // Next match of each favorite team that isn't playing today.
  const today = jerusalemYmd();
  const future = (up.data?.matches ?? []).filter((m) => jerusalemYmd(new Date(m.kickoff)) > today);
  const nextFav: Match[] = [];
  for (const id of favs) {
    if (all.some((m) => m.home.id === id || m.away.id === id)) continue;
    const m = future.find((x) => x.home.id === id || x.away.id === id);
    if (m && !nextFav.includes(m)) nextFav.push(m);
  }
  nextFav.sort((a, b) => a.kickoff.localeCompare(b.kickoff));

  return (
    <>
      <ScreenHeader
        title="היום"
        right={
          <div className="flex items-center gap-3">
            <UpdatedAgo iso={d?.updatedAt} loading={loading} error={error} onRefresh={() => { reload(); up.reload(); }} />
            <button
              type="button"
              onClick={() => openSheet({ kind: 'favorites' })}
              className="whitespace-nowrap rounded-full bg-white px-3 py-1 text-sm font-medium shadow-sm active:bg-slate-50"
            >
              ⭐ {favs.size > 0 ? `הקבוצות שלי (${favs.size})` : 'בחירת קבוצות'}
            </button>
          </div>
        }
      />
      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : d?.sources} />
      {!d && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={3} />)}
      {d && visible.length === 0 && (
        <div className="mb-4 rounded-xl bg-white px-3 py-3 text-center text-sm text-slate-500 shadow-sm">
          {all.length === 0
            ? 'אין היום משחקים בליגת העל, בפרמייר ליג או בליגת האלופות'
            : 'אין היום משחקים בשידור בישראל'}
        </div>
      )}

      {liveMatches.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-red-600">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" /> עכשיו בשידור חי
          </h2>
          <div className="space-y-2">
            {liveMatches.map((m) => <MatchCard key={m.id} m={m} fav={isFav(m)} />)}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section className="mb-4">
          {liveMatches.length > 0 && <h2 className="mb-2 text-sm font-bold text-slate-600">משחקי היום</h2>}
          <div className="space-y-2">
            {rest.map((m) => <MatchCard key={m.id} m={m} fav={isFav(m)} />)}
          </div>
        </section>
      )}

      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="mb-4 w-full text-center text-xs text-slate-500 underline"
        >
          {showAll ? 'הסתר משחקים ללא שידור בישראל' : `עוד ${hidden} משחקים היום ללא שידור בישראל`}
        </button>
      )}

      {favs.size > 0 && up.data && !up.stored && nextFav.length > 0 && <SourceNotice sources={up.data.sources.filter((s) => !d?.sources.some((x) => x.label === s.label && !x.ok))} />}
      {nextFav.length > 0 && (
        <section className="mb-5">
          <h2 className="mb-2 text-lg font-extrabold">⭐ המשחק הבא של הקבוצות שלי</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
            {nextFav.map((m) => <MatchRow key={m.id} m={m} fav showDay />)}
          </ul>
        </section>
      )}

    </>
  );
}

function MatchCard({ m, fav }: { m: Match; fav: boolean }) {
  const isLive = m.status === 'live';
  const hasScore = m.home.score !== null && m.away.score !== null;
  const ring = isLive ? 'ring-2 ring-red-500/70' : fav ? 'ring-2 ring-amber-400' : '';
  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => openMatch(m.id)}
      onKeyDown={(e) => e.key === 'Enter' && openMatch(m.id)}
      aria-label={`${m.home.name} - ${m.away.name}`}
      className={`cursor-pointer rounded-xl bg-white p-3 shadow-sm transition-opacity active:opacity-60 ${ring}`}
    >
      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
        <span>
          {fav && '⭐ '}
          {LEAGUES[m.league].name}
          {m.round ? ` · ${m.round}` : ''}
        </span>
        <span className="tabular font-medium">
          {isLive ? <span dir="ltr" className="font-bold text-red-600">{m.minute ?? 'חי'}</span> : m.status === 'post' ? 'הסתיים' : null}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <TeamName name={m.home.name} logo={m.home.logo} />
        <div className={`tabular min-w-16 text-center text-xl font-extrabold ${isLive ? 'text-red-600' : ''}`}>
          {hasScore ? (
            // RTL: home score on the right, next to the home team.
            <span dir="ltr">{m.away.score} - {m.home.score}</span>
          ) : (
            <span className="text-base font-bold text-slate-400">{fmtTime(m.kickoff)}</span>
          )}
        </div>
        <TeamName name={m.away.name} logo={m.away.logo} end />
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-1">
        <Channels m={m} />
      </div>
    </article>
  );
}

/** Compact row for upcoming matches. */
function MatchRow({ m, fav, showDay }: { m: Match; fav: boolean; showDay?: boolean }) {
  return (
    <li
      role="button"
      tabIndex={0}
      onClick={() => openMatch(m.id)}
      onKeyDown={(e) => e.key === 'Enter' && openMatch(m.id)}
      className={`flex cursor-pointer items-center gap-3 px-3 py-2.5 active:opacity-60 ${fav ? 'bg-amber-50' : ''}`}
    >
      <div className="w-12 shrink-0 text-center">
        <div className="tabular text-sm font-bold">{fmtTime(m.kickoff)}</div>
        {showDay && <div className="text-[0.6875rem] text-slate-500">{fmtDay(jerusalemYmd(new Date(m.kickoff))).replace(/^(היום|מחר) · /, '')}</div>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">
          {fav && '⭐ '}
          {m.home.name} - {m.away.name}
        </div>
        <div className="truncate text-xs text-slate-500">{LEAGUES[m.league].name}</div>
      </div>
      <div className="flex max-w-28 shrink-0 flex-wrap justify-end gap-1">
        <Channels m={m} compact />
      </div>
    </li>
  );
}

function Channels({ m, compact }: { m: Match; compact?: boolean }) {
  if (m.channels.length === 0) {
    return <span className="text-xs text-slate-400">{compact ? 'ערוץ טרם פורסם' : 'ערוץ לא ידוע'}</span>;
  }
  return (
    <>
      {m.channels.map((c) => (
        <span key={c.name} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
          📺 {c.name}
        </span>
      ))}
    </>
  );
}

function TeamName({ name, logo, end }: { name: string; logo: string | null; end?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${end ? 'flex-row-reverse text-left' : ''}`}>
      <Logo src={logo} size={28} />
      <span className="truncate font-bold">{name}</span>
    </div>
  );
}

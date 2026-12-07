import { useEffect, useState } from 'react';
import type { Match, TodayResponse } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { useApi } from '../lib/api';
import { fmtTime } from '../lib/format';
import { Empty, LoadError, Logo, ScreenHeader, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

/** Refresh every 60s while a match is live, or should have started but isn't marked live yet. */
function needsRefresh(matches: Match[] | undefined): boolean {
  const now = Date.now();
  return !!matches?.some((m) => m.status === 'live' || (m.status === 'pre' && Date.parse(m.kickoff) <= now));
}

export default function Today() {
  const [refreshMs, setRefreshMs] = useState<number | null>(null);
  const { data: d, error, loading, reload } = useApi<TodayResponse>('/api/today', refreshMs);
  useEffect(() => setRefreshMs(needsRefresh(d?.matches) ? 60000 : null), [d]);

  const liveMatches = d?.matches.filter((m) => m.status === 'live') ?? [];
  const rest = d?.matches.filter((m) => m.status !== 'live') ?? [];

  return (
    <>
      <ScreenHeader title="היום" right={<UpdatedAgo iso={d?.updatedAt} loading={loading} onRefresh={reload} />} />
      <SourceNotice sources={d?.sources} />
      {!d && (error ? <LoadError onRetry={reload} /> : <Skeleton />)}
      {d && d.matches.length === 0 && <Empty>אין היום משחקים בליגת העל, בפרמייר ליג או בליגת האלופות</Empty>}

      {liveMatches.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-red-600">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" /> עכשיו בשידור חי
          </h2>
          <div className="space-y-2">
            {liveMatches.map((m) => (
              <MatchCard key={m.id} m={m} />
            ))}
          </div>
        </section>
      )}

      {rest.length > 0 && (
        <section>
          {liveMatches.length > 0 && <h2 className="mb-2 text-sm font-bold text-slate-600">משחקי היום</h2>}
          <div className="space-y-2">
            {rest.map((m) => (
              <MatchCard key={m.id} m={m} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function MatchCard({ m }: { m: Match }) {
  const isLive = m.status === 'live';
  const hasScore = m.home.score !== null && m.away.score !== null;
  return (
    <article className={`rounded-xl bg-white p-3 shadow-sm ${isLive ? 'ring-2 ring-red-500/70' : ''}`}>
      <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
        <span>{LEAGUES[m.league].name}{m.round ? ` · ${m.round}` : ''}</span>
        <span className="tabular font-medium">
          {isLive ? (
            <span className="font-bold text-red-600">{m.minute ?? 'חי'}</span>
          ) : m.status === 'post' ? (
            'הסתיים'
          ) : null}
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
        {m.channels.length > 0 ? (
          m.channels.map((c) => (
            <span key={c.name} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
              📺 {c.name}
            </span>
          ))
        ) : (
          <span className="text-xs text-slate-400">ערוץ לא ידוע</span>
        )}
      </div>
    </article>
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

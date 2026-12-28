import type { Broadcast, BroadcastsResponse } from '../../shared/types';
import { useMemo } from 'react';
import { mentionsAnyTeam, TEAMS } from '../../shared/teams';
import { useApi, useStored } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { fmtDay, fmtTime } from '../lib/format';
import { Empty, LoadError, Logo, ScreenHeader, Segmented, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';
import Highlights from './Highlights';

const FILTERS = ['football', 'all'] as const;

const VIEWS = ['schedule', 'highlights'] as const;

/** The "שידורים" tab: TV schedule (with where to watch live) and match highlights. */
export default function Broadcasts() {
  const [view, setView] = useStored('tv-view', 'schedule', VIEWS);
  const tabs = (
    <Segmented value={view} onChange={setView} options={[{ value: 'schedule', label: 'לוח שידורים' }, { value: 'highlights', label: 'תקצירים' }]} />
  );
  return view === 'schedule' ? <Schedule tabs={tabs} /> : <Highlights tabs={tabs} />;
}

/** Official places to watch the channels in the schedule. */
const WATCH = [
  { name: 'FreeTV', note: 'ספורט 5 ו-ONE · מנוי בתשלום', url: 'https://freetv.tv/' },
  { name: 'אתר ספורט 5', note: 'שידורים נבחרים חינם', url: 'https://www.sport5.co.il/' },
  { name: 'כאן 11', note: 'חינם', url: 'https://www.kan.org.il/live/' },
];

function WatchLive() {
  return (
    <details className="mb-3 overflow-hidden rounded-xl bg-white shadow-sm">
      <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium">📺 איפה צופים בשידור חי</summary>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {WATCH.map((w) => (
          <li key={w.name}>
            <a href={w.url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between px-3 py-2.5">
              <span className="text-sm font-bold text-brand-600">{w.name}</span>
              <span className="text-xs text-slate-500">{w.note}</span>
            </a>
          </li>
        ))}
        <li className="px-3 py-2 text-xs text-slate-500">ספורט 1–6: דרך ספקי הטלוויזיה (HOT, yes, סלקום, פרטנר)</li>
      </ul>
    </details>
  );
}

function Schedule({ tabs }: { tabs: React.ReactNode }) {
  const { data, error, loading, stored, reload } = useApi<BroadcastsResponse>('/api/broadcasts');
  const [filter, setFilter] = useStored('tv-filter', 'football', FILTERS);
  const now = Date.now();
  const favs = useFavorites();
  const [mine, setMine] = useStored('tv-mine', 'off', ['on', 'off'] as const);
  const onlyMine = mine === 'on' && favs.size > 0;
  const favTeams = useMemo(() => TEAMS.filter((t) => favs.has(t.id)), [favs]);

  // Hide what already ended (assume ~2h), keep the rest grouped by day.
  const items = (data?.items ?? []).filter(
    (b) =>
      (filter === 'all' || b.football) &&
      (!onlyMine || mentionsAnyTeam(`${b.event} ${b.title}`, favTeams)) &&
      Date.parse(b.start) > now - 2 * 3600 * 1000,
  );
  const days = new Map<string, Broadcast[]>();
  for (const b of items) days.set(b.day, [...(days.get(b.day) ?? []), b]);

  return (
    <>
      <ScreenHeader title="שידורים" right={<UpdatedAgo iso={data?.updatedAt} loading={loading} error={error} onRefresh={reload} />} />
      {tabs}
      <WatchLive />
      <label className="mb-3 flex cursor-pointer items-center justify-between rounded-xl bg-white px-3 py-2.5 shadow-sm">
        <span className="text-sm font-medium">כדורגל בלבד</span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-brand-600"
          checked={filter === 'football'}
          onChange={(e) => setFilter(e.target.checked ? 'football' : 'all')}
        />
      </label>
      {favs.size > 0 && (
        <label className="mb-3 flex cursor-pointer items-center justify-between rounded-xl bg-white px-3 py-2.5 shadow-sm">
          <span className="text-sm font-medium">⭐ רק המשחקים של הקבוצות שלי</span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-brand-600"
            checked={mine === 'on'}
            onChange={(e) => setMine(e.target.checked ? 'on' : 'off')}
          />
        </label>
      )}
      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={8} />)}
      {data && items.length === 0 && <Empty>{onlyMine ? 'אין שידורים קרובים של הקבוצות שלך' : 'אין שידורים קרובים'}</Empty>}

      {[...days].map(([day, list]) => (
        <section key={day} className="mb-4">
          <h2 className="sticky top-0 z-10 -mx-3 mb-1 bg-page/95 px-3 py-1.5 text-sm font-bold text-slate-700 backdrop-blur">
            {fmtDay(day)}
          </h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
            {list.map((b) => {
              const onAir = Date.parse(b.start) <= now;
              return (
                <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
                  <span className={`tabular w-11 shrink-0 text-sm font-bold ${onAir ? 'text-live-600' : ''}`}>
                    {fmtTime(b.start)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{b.event}</div>
                    {b.competition && <div className="truncate text-xs text-slate-500">{b.competition}</div>}
                  </div>
                  <div className="flex w-20 shrink-0 flex-col items-center gap-0.5">
                    <span className="rounded bg-[#fff] px-1 py-0.5"><Logo src={b.channel.logo} size={18} width={52} /></span>
                    <span className="max-w-full truncate text-[0.6875rem] text-slate-500">{b.channel.name}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {data && items.length > 0 && (
        <p className="py-2 text-center text-xs text-slate-400">לוח השידורים מטלספורט, כ-5 ימים קדימה</p>
      )}
    </>
  );
}

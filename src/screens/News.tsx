import type { LeagueKey, NewsResponse } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { useMemo, useState } from 'react';
import { startNewsVisit } from '../lib/newsSeen';
import { mentionsAnyTeam, TEAMS } from '../../shared/teams';
import { useApi, useNow, useStored } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { fmtAgo } from '../lib/format';
import { openArticle } from '../lib/sheets';
import { Empty, LoadError, ScreenHeader, Segmented, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

type Filter = LeagueKey | 'all';
const FILTERS: Filter[] = ['all', ...LEAGUE_KEYS];

export default function News() {
  const [league, setLeague] = useStored<Filter>('news-league', 'all', FILTERS);
  const { data, error, loading, stored, reload } = useApi<NewsResponse>(`/api/news?league=${league}`);
  const now = useNow(60000);
  const [lastVisit] = useState(() => startNewsVisit());
  const favs = useFavorites();
  const [mine, setMine] = useStored('news-mine', 'off', ['on', 'off'] as const);
  const onlyMine = mine === 'on' && favs.size > 0;
  const favTeams = useMemo(() => TEAMS.filter((t) => favs.has(t.id)), [favs]);
  const items = (data?.items ?? []).filter((n) => !onlyMine || mentionsAnyTeam(`${n.title} ${n.summary}`, favTeams));

  return (
    <>
      <ScreenHeader title="חדשות" right={<UpdatedAgo iso={data?.updatedAt} loading={loading} error={error} onRefresh={reload} />} />
      <Segmented
        value={league}
        onChange={setLeague}
        options={[{ value: 'all' as Filter, label: 'הכל' }, ...LEAGUE_KEYS.map((k) => ({ value: k as Filter, label: LEAGUES[k].name }))]}
      />
      {favs.size > 0 && (
        <label className="mb-3 flex cursor-pointer items-center justify-between rounded-xl bg-white px-3 py-2.5 shadow-sm">
          <span className="text-sm font-medium">⭐ רק כתבות על הקבוצות שלי</span>
          <input
            type="checkbox"
            className="h-5 w-5 accent-emerald-600"
            checked={mine === 'on'}
            onChange={(e) => setMine(e.target.checked ? 'on' : 'off')}
          />
        </label>
      )}
      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={6} />)}
      {data && items.length === 0 && <Empty>{onlyMine ? 'אין כרגע כתבות על הקבוצות שלך' : 'אין כתבות כרגע'}</Empty>}

      <div className="space-y-2">
        {items.map((n) => (
          <button
            type="button"
            key={n.id}
            onClick={() => openArticle(n)}
            className="flex w-full gap-3 rounded-xl bg-white p-3 text-right shadow-sm active:bg-slate-50"
          >
            {n.image && (
              <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-24 shrink-0 rounded-lg bg-slate-100 object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 font-bold leading-snug">{n.title}</h3>
              {n.summary && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{n.summary}</p>}
              <div className="mt-1 text-xs text-slate-400">
                {lastVisit && Date.parse(n.publishedAt) > lastVisit && (
                  <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-px text-[0.6875rem] font-bold text-white">חדש</span>
                )}
                {n.source} · {fmtAgo(n.publishedAt, now)}
                {league === 'all' && ` · ${n.leagues.map((l) => LEAGUES[l].name).join(', ')}`}
              </div>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

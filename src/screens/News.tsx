import type { LeagueKey, NewsResponse } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { useApi, useNow, useStored } from '../lib/api';
import { fmtAgo } from '../lib/format';
import { Empty, LoadError, ScreenHeader, Segmented, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

type Filter = LeagueKey | 'all';
const FILTERS: Filter[] = ['all', ...LEAGUE_KEYS];

export default function News() {
  const [league, setLeague] = useStored<Filter>('news-league', 'all', FILTERS);
  const { data, error, loading, reload } = useApi<NewsResponse>(`/api/news?league=${league}`);
  const now = useNow(60000);

  return (
    <>
      <ScreenHeader title="חדשות" right={<UpdatedAgo iso={data?.updatedAt} loading={loading} onRefresh={reload} />} />
      <Segmented
        value={league}
        onChange={setLeague}
        options={[{ value: 'all' as Filter, label: 'הכל' }, ...LEAGUE_KEYS.map((k) => ({ value: k as Filter, label: LEAGUES[k].name }))]}
      />
      <SourceNotice sources={data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={6} />)}
      {data && data.items.length === 0 && <Empty>אין כתבות כרגע</Empty>}

      <div className="space-y-2">
        {data?.items.map((n) => (
          <a
            key={n.id}
            href={n.link}
            target="_blank"
            rel="noopener noreferrer"
            className="flex gap-3 rounded-xl bg-white p-3 shadow-sm active:bg-slate-50"
          >
            {n.image && (
              <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-24 shrink-0 rounded-lg bg-slate-100 object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <h3 className="line-clamp-2 font-bold leading-snug">{n.title}</h3>
              {n.summary && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{n.summary}</p>}
              <div className="mt-1 text-xs text-slate-400">
                {n.source} · {fmtAgo(n.publishedAt, now)}
                {league === 'all' && ` · ${n.leagues.map((l) => LEAGUES[l].name).join(', ')}`}
              </div>
            </div>
          </a>
        ))}
      </div>
    </>
  );
}

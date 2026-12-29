import type { LeagueKey, NewsResponse } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { useMemo, useState } from 'react';
import { startNewsVisit } from '../lib/newsSeen';
import { rankStories, type StoryView } from '../../shared/stories';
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
  const { top, rest } = useMemo(() => {
    const r = rankStories({ items: data?.items ?? [], stories: data?.stories }, favs, now);
    const keep = (v: StoryView) => !onlyMine || v.mine;
    return { top: r.top.filter(keep), rest: r.rest.filter(keep) };
  }, [data, favs, now, onlyMine]);
  const isNew = (v: StoryView) => !!lastVisit && v.latest > lastVisit;
  const card = (v: StoryView) => <StoryCard key={v.id} v={v} isNew={isNew(v)} now={now} showLeague={league === 'all'} />;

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
            className="h-5 w-5 accent-brand-600"
            checked={mine === 'on'}
            onChange={(e) => setMine(e.target.checked ? 'on' : 'off')}
          />
        </label>
      )}
      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={6} />)}
      {data && top.length + rest.length === 0 && <Empty>{onlyMine ? 'אין כרגע כתבות על הקבוצות שלך' : 'אין כתבות כרגע'}</Empty>}

      {top.length > 0 && (
        <>
          <h2 className="mb-2 mt-1 text-sm font-bold text-slate-500">🔥 הכי חשוב עכשיו</h2>
          <div className="space-y-2">{top.map(card)}</div>
          {rest.length > 0 && <h2 className="mb-2 mt-5 text-sm font-bold text-slate-500">כל החדשות</h2>}
        </>
      )}
      <div className="space-y-2">{rest.map(card)}</div>
    </>
  );
}

/** One story: its lead article, and the other sites' articles on the same event behind a toggle. */
function StoryCard({ v, isNew, now, showLeague }: { v: StoryView; isNew: boolean; now: number; showLeague: boolean }) {
  const [open, setOpen] = useState(false);
  const n = v.lead;
  const others = v.items.filter((i) => i.id !== n.id);
  return (
    <div className="overflow-hidden rounded-xl bg-white shadow-sm">
      <button type="button" onClick={() => openArticle(n)} className="flex w-full gap-3 p-3 text-right active:bg-slate-50">
        {n.image && (
          <img src={n.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-lg bg-slate-100 object-cover min-[360px]:w-24" />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-3 font-bold leading-snug">{n.title}</h3>
          {n.summary && <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{n.summary}</p>}
          <div className="mt-1 text-xs text-slate-400">
            {isNew && <span className="ml-1.5 rounded bg-brand-600 px-1.5 py-px text-[0.6875rem] font-bold text-[#fff]">חדש</span>}
            {n.source} · {fmtAgo(n.publishedAt, now)}
            {showLeague && ` · ${n.leagues.map((l) => LEAGUES[l].name).join(', ')}`}
          </div>
        </div>
      </button>
      {others.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex w-full items-center justify-between border-t border-slate-100 px-3 py-2 text-xs font-medium text-slate-500 active:bg-slate-50"
          >
            <span>
              {others.length === 1 ? 'עוד כתבה אחת' : `עוד ${others.length} כתבות`} על הנושא · {v.sources.slice(1).join(', ') || n.source}
            </span>
            <span aria-hidden>{open ? '▴' : '▾'}</span>
          </button>
          {open &&
            others.map((o) => (
              <button
                type="button"
                key={o.id}
                onClick={() => openArticle(o)}
                className="block w-full border-t border-slate-100 px-3 py-2 text-right active:bg-slate-50"
              >
                <span className="line-clamp-2 text-sm font-medium leading-snug">{o.title}</span>
                <span className="text-xs text-slate-400">{o.source} · {fmtAgo(o.publishedAt, now)}</span>
              </button>
            ))}
        </>
      )}
    </div>
  );
}

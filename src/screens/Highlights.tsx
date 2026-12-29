import { useState } from 'react';
import type { Highlight, HighlightsResponse } from '../../shared/types';
import { COMPS } from '../../shared/types';
import { useApi } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { fmtAgo } from '../lib/format';
import { Empty, LoadError, ScreenHeader, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';
import HlsVideo from '../components/HlsVideo';

/** Match highlights: the league's YouTube channel and Walla, played here (a Walla report with no video opens there); my teams first. */
export default function Highlights({ tabs }: { tabs: React.ReactNode }) {
  const { data, error, loading, stored, reload } = useApi<HighlightsResponse>('/api/highlights');
  const favs = useFavorites();
  const [playing, setPlaying] = useState<string | null>(null);
  const items = data?.items ?? [];
  const mine = items.filter((h) => h.teams.some((t) => favs.has(t)));
  const rest = items.filter((h) => !mine.includes(h));

  const list = (hs: Highlight[]) => (
    <ul className="space-y-2">
      {hs.map((h) => {
        const star = h.teams.some((t) => favs.has(t)) && '⭐ ';
        const meta = `${h.source === 'walla' ? 'וואלה ספורט' : 'יוטיוב'} · ${COMPS[h.league].name} · ${fmtAgo(h.published)}`;
        if (h.source === 'walla' && h.video) {
          return (
            <li key={h.id} className="overflow-hidden rounded-xl bg-white shadow-sm">
              {playing === h.id && (
                <>
                  <div className="aspect-video w-full bg-black">
                    <HlsVideo src={h.video} poster={h.image} title={h.title} />
                  </div>
                  <a href={h.url} target="_blank" rel="noopener noreferrer" className="block px-3 pt-2 text-xs text-brand-600">
                    לכתבה המלאה בוואלה ↗
                  </a>
                </>
              )}
              <button type="button" onClick={() => setPlaying(playing === h.id ? null : h.id)} className="flex w-full items-center gap-3 p-2 text-right">
                {playing !== h.id && (
                  <span className="relative shrink-0">
                    {h.image ? (
                      <img src={h.image} alt="" loading="lazy" className="h-[4.5rem] w-24 rounded-lg object-cover min-[360px]:w-32" />
                    ) : (
                      <span className="block h-[4.5rem] w-24 rounded-lg bg-slate-200 min-[360px]:w-32" />
                    )}
                    <span className="absolute inset-0 grid place-items-center text-2xl text-white drop-shadow">▶</span>
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-3 text-sm font-bold">{star}{h.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{meta}</span>
                </span>
              </button>
            </li>
          );
        }
        if (h.source === 'walla') {
          return (
            <li key={h.id} className="overflow-hidden rounded-xl bg-white shadow-sm">
              <a href={h.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 p-2">
                <span className="relative shrink-0">
                  {h.image ? (
                    <img src={h.image} alt="" loading="lazy" className="h-[4.5rem] w-24 rounded-lg min-[360px]:w-32 object-cover" />
                  ) : (
                    <span className="block h-[4.5rem] w-24 rounded-lg min-[360px]:w-32 bg-slate-200" />
                  )}
                  <span className="absolute inset-0 grid place-items-center text-2xl text-white drop-shadow">▶</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-3 text-sm font-bold">{star}{h.title}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{meta} ↗</span>
                </span>
              </a>
            </li>
          );
        }
        return (
          <li key={h.id} className="overflow-hidden rounded-xl bg-white shadow-sm">
            {playing === h.id && (
              <>
                <div className="aspect-video w-full bg-black">
                  <iframe
                    className="h-full w-full"
                    src={`https://www.youtube-nocookie.com/embed/${h.id}?autoplay=1&playsinline=1&rel=0`}
                    title={h.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                  />
                </div>
                <a href={`https://www.youtube.com/watch?v=${h.id}`} target="_blank" rel="noopener noreferrer" className="block px-3 pt-2 text-xs text-brand-600">
                  לא מתנגן? לפתוח ביוטיוב ↗
                </a>
              </>
            )}
            <button type="button" onClick={() => setPlaying(playing === h.id ? null : h.id)} className="flex w-full items-center gap-3 p-2 text-right">
              {playing !== h.id && (
                <span className="relative shrink-0">
                  <img src={`https://i.ytimg.com/vi/${h.id}/mqdefault.jpg`} alt="" loading="lazy" className="h-[4.5rem] w-24 rounded-lg min-[360px]:w-32 object-cover" />
                  <span className="absolute inset-0 grid place-items-center text-2xl text-white drop-shadow">▶</span>
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{star}{h.title}</span>
                <span className="mt-0.5 block text-xs text-slate-500">{meta}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <ScreenHeader title="שידורים" right={<UpdatedAgo iso={data?.updatedAt} loading={loading} error={error} onRefresh={reload} />} />
      {tabs}
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={6} />)}
      {data && items.length === 0 && <Empty>אין תקצירים מהימים האחרונים</Empty>}
      {mine.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-1.5 text-sm font-bold text-slate-700">⭐ הקבוצות שלך</h2>
          {list(mine)}
        </section>
      )}
      {rest.length > 0 && (
        <section className="mb-4">
          {mine.length > 0 && <h2 className="mb-1.5 text-sm font-bold text-slate-700">כל התקצירים</h2>}
          {list(rest)}
        </section>
      )}
      {data && items.length > 0 && (
        <p className="py-2 text-center text-xs text-slate-400">מערוץ היוטיוב של מנהלת הליגות ומוואלה ספורט</p>
      )}
    </>
  );
}

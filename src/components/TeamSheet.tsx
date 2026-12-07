import { useEffect } from 'react';
import type { Player, PlayerPosition, TeamResponse } from '../../shared/types';
import { useApi } from '../lib/api';
import { toggleFavorite, useFavorites } from '../lib/favorites';
import { closeTeam, useOpenTeam } from '../lib/teamSheet';
import { LoadError, Logo, Skeleton, SourceNotice } from './ui';

const GROUPS: { pos: PlayerPosition; label: string }[] = [
  { pos: 'GK', label: 'שוערים' },
  { pos: 'DEF', label: 'הגנה' },
  { pos: 'MID', label: 'קישור' },
  { pos: 'ATT', label: 'התקפה' },
  { pos: 'OTHER', label: 'אחר' },
];

/** Full-screen squad sheet for the team opened with openTeam(). */
export default function TeamSheet() {
  const id = useOpenTeam();
  useEffect(() => {
    if (id === null) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeTeam();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [id]);
  if (id === null) return null;
  return <Sheet key={id} id={id} />;
}

function Sheet({ id }: { id: number }) {
  const { data, error, stored, reload } = useApi<TeamResponse>(`/api/team?id=${id}`);
  const favs = useFavorites();
  const fav = favs.has(id);
  const top = data ? [...data.squad].filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 3) : [];

  return (
    <div className="pt-safe fixed inset-0 z-30 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label={data?.name ?? 'סגל'}>
      <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col overflow-y-auto px-3 pb-safe">
        <header className="sticky top-0 z-10 -mx-3 mb-3 flex items-center gap-3 bg-page px-3 py-3">
          <Logo src={data?.logo ?? null} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-extrabold">{data?.name ?? '…'}</h2>
            <div className="truncate text-xs text-slate-500">
              {[data?.league?.replace(/ Winner$/, ''), data?.coach && `מאמן: ${data.coach}`].filter(Boolean).join(' · ')}
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleFavorite(id)}
            aria-pressed={fav}
            aria-label={fav ? 'הסרה מהקבוצות שלי' : 'הוספה לקבוצות שלי'}
            className={`h-9 w-9 rounded-full text-lg ${fav ? 'bg-amber-100' : 'bg-white shadow-sm grayscale'}`}
          >
            ⭐
          </button>
          <button type="button" onClick={closeTeam} className="rounded-lg bg-emerald-600 px-4 py-1.5 text-sm font-bold text-[#fff]">
            סגירה
          </button>
        </header>

        <SourceNotice sources={stored ? undefined : data?.sources} />
        {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={10} />)}
        {data && data.squad.length === 0 && <p className="py-8 text-center text-sm text-slate-500">הסגל לא זמין כרגע</p>}

        {top.length > 0 && (
          <section className="mb-4">
            <h3 className="mb-1 text-sm font-bold text-slate-700">מלכי השערים בליגה</h3>
            <div className="grid grid-cols-3 gap-2">
              {top.map((p) => (
                <div key={p.id} className="rounded-xl bg-white p-2 text-center shadow-sm">
                  <div className="tabular text-2xl font-extrabold">{p.goals}</div>
                  <div className="truncate text-xs font-medium">{p.name}</div>
                </div>
              ))}
            </div>
          </section>
        )}

        {data &&
          GROUPS.map(({ pos, label }) => {
            const players = data.squad.filter((p) => p.position === pos);
            if (players.length === 0) return null;
            return (
              <section key={pos} className="mb-4">
                <div className="mb-1 flex items-end text-xs text-slate-500">
                  <h3 className="flex-1 text-sm font-bold text-slate-700">{label}</h3>
                  <span className="w-9 text-center" title="הופעות בליגה">הופ׳</span>
                  <span className="w-9 text-center" title="שערים בליגה">⚽</span>
                  <span className="w-9 text-center" title="בישולים בליגה">בישול</span>
                </div>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
                  {players.map((p) => <PlayerRow key={p.id} p={p} />)}
                </ul>
              </section>
            );
          })}
        {data && data.squad.length > 0 && <p className="mb-4 text-center text-xs text-slate-400">הנתונים לעונה הנוכחית, במשחקי הליגה בלבד</p>}
      </div>
    </div>
  );
}

function PlayerRow({ p }: { p: Player }) {
  const meta = [p.age && `גיל ${p.age}`, p.nationality && p.nationality !== 'ישראל' ? p.nationality : null].filter(Boolean).join(' · ');
  return (
    <li className="flex items-center gap-2 px-3 py-2 text-sm">
      <span className="tabular w-7 shrink-0 text-center font-bold text-slate-400">{p.number ?? ''}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">
          {p.name}
          {p.redCards > 0 && <span className="mr-1 inline-block h-3 w-2 rounded-[2px] bg-red-500 align-middle" title="כרטיס אדום" />}
        </div>
        {meta && <div className="truncate text-xs text-slate-500">{meta}</div>}
      </div>
      <span className="tabular w-9 text-center">{p.appearances}</span>
      <span className={`tabular w-9 text-center ${p.goals ? 'font-bold' : 'text-slate-400'}`}>{p.goals}</span>
      <span className={`tabular w-9 text-center ${p.assists ? '' : 'text-slate-400'}`}>{p.assists}</span>
    </li>
  );
}

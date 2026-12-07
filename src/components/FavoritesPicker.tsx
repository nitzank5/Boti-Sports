import { useMemo, useState } from 'react';
import type { LeagueKey } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { norm, TEAMS } from '../../shared/teams';
import { toggleFavorite, useFavorites } from '../lib/favorites';
import { SheetFrame } from './Sheet';
import { Segmented } from './ui';

/** Full-screen sheet to pick favorite teams. */
export default function FavoritesPicker() {
  const favs = useFavorites();
  const [league, setLeague] = useState<LeagueKey>('isr');
  const [q, setQ] = useState('');

  const list = useMemo(() => {
    const nq = norm(q);
    return TEAMS.filter((t) =>
      nq ? [t.name, ...t.aliases].some((n) => norm(n).includes(nq)) : t.leagues.includes(league),
    ).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }, [league, q]);
  const chosen = TEAMS.filter((t) => favs.has(t.id));

  return (
    <SheetFrame label="הקבוצות שלי" title={<h2 className="text-2xl font-extrabold">⭐ הקבוצות שלי</h2>}>
        {chosen.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {chosen.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleFavorite(t.id)}
                className="rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-900"
                aria-label={`הסרת ${t.name}`}
              >
                {t.name} ✕
              </button>
            ))}
          </div>
        )}

        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="חיפוש קבוצה…"
          className="mb-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base outline-none focus:border-emerald-500"
        />
        {!q && <Segmented value={league} onChange={setLeague} options={LEAGUE_KEYS.map((k) => ({ value: k, label: LEAGUES[k].name }))} />}

        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
          {list.map((t) => {
            const on = favs.has(t.id);
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => toggleFavorite(t.id)}
                  aria-pressed={on}
                  className="flex w-full items-center justify-between px-3 py-3 text-right active:bg-slate-50"
                >
                  <span className={on ? 'font-bold' : ''}>{t.name}</span>
                  <span className={`text-xl ${on ? '' : 'opacity-25 grayscale'}`} aria-hidden>
                    ⭐
                  </span>
                </button>
              </li>
            );
          })}
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">לא נמצאה קבוצה</li>}
        </ul>
    </SheetFrame>
  );
}

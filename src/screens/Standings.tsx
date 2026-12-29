import { useState } from 'react';
import type { LeaderEntry, LeagueKey, StandingsResponse } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { useApi, useStored } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import Rounds from './Rounds';
import { openTeam } from '../lib/sheets';
import { Empty, LoadError, Logo, ScreenHeader, Segmented, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

type View = 'table' | 'rounds' | 'scorers';

export default function Standings() {
  const [league, setLeague] = useStored<LeagueKey>('table-league', 'isr', LEAGUE_KEYS);
  const [view, setView] = useStored<View>('table-view', 'table', ['table', 'rounds', 'scorers']);
  const { data, error, loading, stored, reload } = useApi<StandingsResponse>(view !== 'rounds' ? `/api/standings?league=${league}` : null);
  const favs = useFavorites();

  return (
    <>
      <ScreenHeader title="טבלאות" right={view !== 'rounds' ? <UpdatedAgo iso={data?.updatedAt} loading={loading} error={error} onRefresh={reload} /> : undefined} />
      <Segmented value={league} onChange={setLeague} options={LEAGUE_KEYS.map((k) => ({ value: k, label: LEAGUES[k].name }))} />
      <Segmented value={view} onChange={setView} options={[{ value: 'table', label: 'טבלה' }, { value: 'rounds', label: 'מחזורים' }, { value: 'scorers', label: 'כובשים' }]} />
      {view === 'rounds' && <Rounds key={league} league={league} />}
      {view === 'table' && <TableView data={data} error={error} stored={stored} reload={reload} favs={favs} />}
      {view === 'scorers' && (
        <>
          <SourceNotice sources={stored ? undefined : data?.sources} />
          {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={8} />)}
          {data && data.scorers.length === 0 && data.assists.length === 0 && <Empty>הנתונים לא זמינים כרגע</Empty>}
          {data && data.scorers.length > 0 && <Leaders title="מלך השערים" unit="שערים" list={data.scorers} />}
          {data && data.assists.length > 0 && <Leaders title="מלך הבישולים" unit="בישולים" list={data.assists} />}
          {data && data.scorers.length > 0 && <p className="mb-4 text-center text-xs text-slate-400">לפי ONE, במסגרת {LEAGUES[league].name} בלבד</p>}
        </>
      )}
    </>
  );
}

function TableView({ data, error, stored, reload, favs }: {
  data: StandingsResponse | null; error: string | null; stored: boolean; reload: () => void; favs: Set<number>;
}) {
  const empty = data && data.groups.every((g) => g.rows.length === 0);
  return (
    <>
      {/* Old notices from the stored copy would be misleading; wait for fresh data. */}
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={10} />)}
      {empty && <Empty>הטבלה לא זמינה כרגע</Empty>}
      {data?.live && (
        <p className="mb-2 flex items-center gap-1.5 rounded-lg bg-live-50 px-3 py-2 text-xs font-medium text-live-600">
          <span className="h-2 w-2 animate-pulse rounded-full bg-live-500" />
          טבלה חיה: כוללת את המשחקים שרצים עכשיו
        </p>
      )}

      {data?.groups.map((g) => (
        <section key={g.name || 'main'} className="mb-4">
          {g.name && <h2 className="mb-1 text-sm font-bold text-slate-700">{g.name}</h2>}
          <div className="overflow-hidden rounded-xl bg-white shadow-sm">
            <table className="tabular w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="w-8 py-2 font-medium">#</th>
                  <th className="py-2 text-right font-medium">קבוצה</th>
                  <th className="w-8 font-medium">מש׳</th>
                  <th className="hidden w-8 font-medium sm:table-cell">נ׳</th>
                  <th className="hidden w-8 font-medium sm:table-cell">ת׳</th>
                  <th className="hidden w-8 font-medium sm:table-cell">ה׳</th>
                  <th className="hidden w-14 font-medium sm:table-cell">שערים</th>
                  <th className="w-9 font-medium">הפרש</th>
                  <th className="w-9 font-bold text-slate-700">נק׳</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.teamId} className={`border-t border-slate-100 ${favs.has(r.teamId) ? 'bg-amber-50 font-bold' : ''}`}>
                    <td className="py-2 text-center text-slate-500" style={{ boxShadow: r.zoneColor ? `inset -3px 0 ${r.zoneColor}` : undefined }}>
                      {r.position}
                      {r.move != null && (
                        <span className={`block text-[0.625rem] leading-none ${r.move > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                          {r.move > 0 ? `▲${r.move}` : `▼${-r.move}`}
                        </span>
                      )}
                    </td>
                    <td className="max-w-0 py-2">
                      <button type="button" onClick={() => openTeam(r.teamId)} className="flex w-full items-center gap-2 text-right">
                        <Logo src={r.logo} size={20} />
                        <span className="truncate font-medium">{favs.has(r.teamId) && '⭐ '}{r.name}</span>
                        {r.live && (
                          <span className="tabular shrink-0 rounded bg-live-50 px-1 text-[0.6875rem] font-bold text-live-600" dir="ltr">
                            {r.live.goalsFor}-{r.live.goalsAgainst}{r.live.minute ? ` ${r.live.minute}` : ''}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="text-center">{r.played}</td>
                    <td className="hidden text-center sm:table-cell">{r.wins}</td>
                    <td className="hidden text-center sm:table-cell">{r.draws}</td>
                    <td className="hidden text-center sm:table-cell">{r.losses}</td>
                    <td className="hidden text-center sm:table-cell" dir="ltr">{r.goalsFor}:{r.goalsAgainst}</td>
                    <td className="text-center" dir="ltr">{r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}</td>
                    <td className="text-center font-bold">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      {data && data.zones.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {data.zones.map((z) => (
            <span key={z.name} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: z.color }} />
              {z.name}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function Leaders({ title, unit, list }: { title: string; unit: string; list: LeaderEntry[] }) {
  // Equal counts share a rank: 1, 2, 2, 4 ...
  const ranks = list.map((p, i) => (i > 0 && list[i - 1].count === p.count ? null : i + 1));
  let shown = 0;
  return (
    <section className="mb-4">
      <div className="mb-1 flex items-end justify-between">
        <h2 className="text-sm font-bold text-slate-700">{title}</h2>
        <span className="text-xs text-slate-500">{unit}</span>
      </div>
      <ol className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
        {list.map((p, i) => {
          if (ranks[i] !== null) shown = ranks[i]!;
          return (
            <li key={p.playerId} className={`flex items-center gap-2 px-3 py-2 text-sm ${shown === 1 ? 'bg-amber-50' : ''}`}>
              <span className="tabular w-6 shrink-0 text-center text-slate-400">{ranks[i] ?? ''}</span>
              <Photo src={p.photo} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{p.name}</div>
                <div className="flex items-center gap-1 truncate text-xs text-slate-500">
                  <Logo src={p.teamLogo} size={14} />
                  {p.team}
                </div>
              </div>
              <span className="tabular w-8 text-center text-base font-extrabold">{p.count}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Round player photo; a plain circle when ONE has none or it fails to load. */
function Photo({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-slate-100">
      {src && !failed && <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover object-top" />}
    </span>
  );
}

import type { LeagueKey, StandingsResponse } from '../../shared/types';
import { LEAGUE_KEYS, LEAGUES } from '../../shared/types';
import { useApi, useStored } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import Rounds from './Rounds';
import { openTeam } from '../lib/teamSheet';
import { Empty, LoadError, Logo, ScreenHeader, Segmented, Skeleton, SourceNotice, UpdatedAgo } from '../components/ui';

type View = 'table' | 'rounds';

export default function Standings() {
  const [league, setLeague] = useStored<LeagueKey>('table-league', 'isr', LEAGUE_KEYS);
  const [view, setView] = useStored<View>('table-view', 'table', ['table', 'rounds']);
  const { data, error, loading, stored, reload } = useApi<StandingsResponse>(view === 'table' ? `/api/standings?league=${league}` : null);
  const favs = useFavorites();

  return (
    <>
      <ScreenHeader title="טבלאות" right={view === 'table' ? <UpdatedAgo iso={data?.updatedAt} loading={loading} error={error} onRefresh={reload} /> : undefined} />
      <Segmented value={league} onChange={setLeague} options={LEAGUE_KEYS.map((k) => ({ value: k, label: LEAGUES[k].name }))} />
      <Segmented value={view} onChange={setView} options={[{ value: 'table', label: 'טבלה' }, { value: 'rounds', label: 'מחזורים ותוצאות' }]} />
      {view === 'rounds' ? <Rounds key={league} league={league} /> : <TableView data={data} error={error} stored={stored} reload={reload} favs={favs} />}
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
                    </td>
                    <td className="max-w-0 py-2">
                      <button type="button" onClick={() => openTeam(r.teamId)} className="flex w-full items-center gap-2 text-right">
                        <Logo src={r.logo} size={20} />
                        <span className="truncate font-medium">{favs.has(r.teamId) && '⭐ '}{r.name}</span>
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

import type { Player, PlayerPosition, TeamMatch, TeamResponse } from '../../shared/types';
import { form, resultFor, type Result } from '../../shared/form';
import { useApi, useStored } from '../lib/api';
import { toggleFavorite, useFavorites } from '../lib/favorites';
import { fmtShortDate, fmtTime } from '../lib/format';
import { openMatch } from '../lib/sheets';
import { SheetFrame } from './Sheet';
import { LoadError, Logo, Segmented, Skeleton, SourceNotice } from './ui';

const RESULT_STYLE: Record<Result, { label: string; cls: string }> = {
  W: { label: 'נ', cls: 'bg-emerald-600 text-white' },
  D: { label: 'ת', cls: 'bg-slate-400 text-white' },
  L: { label: 'ה', cls: 'bg-red-500 text-white' },
};

const GROUPS: { pos: PlayerPosition; label: string }[] = [
  { pos: 'GK', label: 'שוערים' },
  { pos: 'DEF', label: 'הגנה' },
  { pos: 'MID', label: 'קישור' },
  { pos: 'ATT', label: 'התקפה' },
  { pos: 'OTHER', label: 'אחר' },
];

/** Matches (form, upcoming, results) and squad of one team. */
export default function TeamSheet({ id }: { id: number }) {
  const { data, error, stored, reload } = useApi<TeamResponse>(`/api/team?id=${id}`);
  const [view, setView] = useStored('team-view', 'matches', ['matches', 'squad'] as const);
  const favs = useFavorites();
  const fav = favs.has(id);
  const top = data ? [...data.squad].filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals || b.assists - a.assists).slice(0, 3) : [];

  return (
    <SheetFrame
      label={data?.name ?? 'סגל'}
      actions={
        <button
          type="button"
          onClick={() => toggleFavorite(id)}
          aria-pressed={fav}
          aria-label={fav ? 'הסרה מהקבוצות שלי' : 'הוספה לקבוצות שלי'}
          className={`h-9 w-9 rounded-full text-lg ${fav ? 'bg-amber-100' : 'bg-white shadow-sm grayscale'}`}
        >
          ⭐
        </button>
      }
      title={
        <div className="flex items-center gap-3">
          <Logo src={data?.logo ?? null} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-extrabold">{data?.name ?? '…'}</h2>
            <div className="truncate text-xs text-slate-500">
              {[data?.league?.replace(/ Winner$/, ''), data?.coach && `מאמן: ${data.coach}`].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>
      }
    >
        <SourceNotice sources={stored ? undefined : data?.sources} />
        <Segmented value={view} onChange={setView} options={[{ value: 'matches', label: 'משחקים' }, { value: 'squad', label: 'סגל' }]} />
        {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={10} />)}
        {data && view === 'matches' && <MatchesView team={data} />}
        {data && view === 'squad' && data.squad.length === 0 && <p className="py-8 text-center text-sm text-slate-500">הסגל לא זמין כרגע</p>}

        {view === 'squad' && top.length > 0 && (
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

        {data && view === 'squad' &&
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
        {data && view === 'squad' && data.squad.length > 0 && <p className="mb-4 text-center text-xs text-slate-400">הנתונים לעונה הנוכחית, במשחקי הליגה בלבד</p>}
    </SheetFrame>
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

function MatchesView({ team }: { team: TeamResponse }) {
  const last = form(team.recent, team.id);
  if (team.recent.length === 0 && team.upcoming.length === 0)
    return <p className="py-8 text-center text-sm text-slate-500">המשחקים לא זמינים כרגע</p>;
  return (
    <>
      {last.length > 0 && (
        <section className="mb-4 flex items-center justify-between rounded-xl bg-white px-3 py-2.5 shadow-sm">
          <div>
            <h3 className="text-sm font-bold">כושר</h3>
            <div className="text-xs text-slate-500">{last.length} משחקים אחרונים, האחרון משמאל</div>
          </div>
          <div className="flex gap-1">
            {last.map((r, i) => (
              <span key={i} className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${RESULT_STYLE[r].cls}`}>
                {RESULT_STYLE[r].label}
              </span>
            ))}
          </div>
        </section>
      )}
      {team.upcoming.length > 0 && <MatchList title="משחקים קרובים" matches={team.upcoming} teamId={team.id} />}
      {team.recent.length > 0 && <MatchList title="תוצאות אחרונות" matches={team.recent} teamId={team.id} />}
      <p className="mb-4 text-center text-xs text-slate-400">כל המסגרות: ליגה, גביעים ואירופה</p>
    </>
  );
}

function MatchList({ title, matches, teamId }: { title: string; matches: TeamMatch[]; teamId: number }) {
  return (
    <section className="mb-4">
      <h3 className="mb-1 text-sm font-bold text-slate-700">{title}</h3>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
        {matches.map((m) => <MatchRow key={m.id} m={m} teamId={teamId} />)}
      </ul>
    </section>
  );
}

function MatchRow({ m, teamId }: { m: TeamMatch; teamId: number }) {
  const home = m.home.id === teamId;
  const opp = home ? m.away : m.home;
  const mine = home ? m.home.score : m.away.score;
  const theirs = home ? m.away.score : m.home.score;
  const r = resultFor(m, teamId);
  const body = (
    <>
      <div className="w-14 shrink-0 text-xs text-slate-500">
        <div>{fmtShortDate(m.kickoff)}</div>
        {mine == null && <div className="tabular font-bold text-slate-700">{fmtTime(m.kickoff)}</div>}
      </div>
      <Logo src={opp.logo} size={22} />
      <div className="min-w-0 flex-1 text-right">
        <div className="truncate text-sm font-medium">
          {opp.name} <span className="text-xs font-normal text-slate-400">({home ? 'בית' : 'חוץ'})</span>
        </div>
        <div className="truncate text-xs text-slate-500">{m.competition}</div>
      </div>
      {mine != null && theirs != null && (
        <span
          dir="ltr"
          className={`tabular shrink-0 rounded-lg px-2 py-0.5 text-sm font-bold ${m.live ? 'bg-live-50 text-live-600' : r ? RESULT_STYLE[r].cls : ''}`}
          title={m.penalties ? `פנדלים ${m.penalties}` : undefined}
        >
          {theirs}-{mine}
        </span>
      )}
    </>
  );
  return (
    <li>
      {m.hasPage ? (
        <button type="button" onClick={() => openMatch(m.id)} className="flex w-full items-center gap-2 px-3 py-2 active:bg-slate-50">
          {body}
        </button>
      ) : (
        <div className="flex items-center gap-2 px-3 py-2">{body}</div>
      )}
    </li>
  );
}

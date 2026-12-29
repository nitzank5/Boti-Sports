import { useRef, useState } from 'react';
import type { HighlightsResponse, Match, MatchPreviewResponse, LineupPlayer, MatchDetailResponse, MatchEvent, MatchStats, StatKey } from '../../shared/types';
import { highlightFor } from '../../shared/highlights';
import HighlightPlayer from './HighlightPlayer';
import FormDots from './FormDots';
import { COMPS } from '../../shared/types';
import { useApi } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { fmtDay, fmtTime, jerusalemYmd } from '../lib/format';
import { openTeam } from '../lib/sheets';
import { SheetFrame } from './Sheet';
import { LoadError, Logo, Skeleton, SourceNotice } from './ui';

/** One match: score, timeline and lineups. Refreshes while live, and before kickoff (lineups). */
export default function MatchSheet({ id }: { id: number }) {
  const refresh = useRef<number | null>(null);
  const { data, error, stored, reload } = useApi<MatchDetailResponse>(`/api/match?id=${id}`, refresh.current);
  const m = data?.match;
  const soon = m && m.status === 'pre' && Date.parse(m.kickoff) - Date.now() < 2 * 3600_000;
  refresh.current = m?.status === 'live' ? 30_000 : soon ? 120_000 : null;
  const favs = useFavorites();

  return (
    <SheetFrame
      label={m ? `${m.home.name} - ${m.away.name}` : 'משחק'}
      title={m ? <Scoreboard data={data!} fav={(tid) => favs.has(tid)} /> : <div className="h-24" />}
    >
      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={8} />)}
      {data && (
        <>
          {m?.status === 'post' && <MatchHighlight data={data} />}
          {m?.status === 'pre' && <Preview m={m} />}
          {data.events.length > 0 && <Timeline events={data.events} />}
          {data.stats && <Stats stats={data.stats} />}
          <Lineups data={data} />
        </>
      )}
    </SheetFrame>
  );
}

/** Before kickoff: each team's form and their past meetings. */
function Preview({ m }: { m: Match }) {
  const { data } = useApi<MatchPreviewResponse>(`/api/preview?id=${m.id}`);
  if (!data) return null;
  const { form, meetings, record } = data;
  if (form.home.length === 0 && form.away.length === 0 && meetings.length === 0) return null;
  const name = (id: number) => (id === m.home.id ? m.home.short ?? m.home.name : id === m.away.id ? m.away.short ?? m.away.name : '');
  return (
    <>
      {(form.home.length > 0 || form.away.length > 0) && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-slate-700">כושר</h3>
          <div className="divide-y divide-slate-100 rounded-xl bg-white px-3 shadow-sm">
            {([[m.home.id, form.home], [m.away.id, form.away]] as const).map(([id, f]) => (
              <div key={id} className="flex items-center justify-between gap-2 py-2">
                <span className="truncate text-sm font-medium">{name(id)}</span>
                {f.length > 0 ? <FormDots results={[...f]} size={6} /> : <span className="text-xs text-slate-400">אין נתונים</span>}
              </div>
            ))}
          </div>
          <p className="mt-1 text-[0.6875rem] text-slate-400">5 משחקים אחרונים בכל המסגרות, האחרון משמאל</p>
        </section>
      )}
      {meetings.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-slate-700">מפגשים קודמים</h3>
          <div className="rounded-xl bg-white shadow-sm">
            {record && (
              <div className="tabular flex items-center justify-between border-b border-slate-100 px-3 py-2 text-center text-xs text-slate-500">
                <span><b className="block text-lg text-slate-900">{record.homeWins}</b>{name(m.home.id)}</span>
                <span><b className="block text-lg text-slate-900">{record.draws}</b>תיקו</span>
                <span><b className="block text-lg text-slate-900">{record.awayWins}</b>{name(m.away.id)}</span>
              </div>
            )}
            <ul className="divide-y divide-slate-100">
              {meetings.map((x) => (
                <li key={x.date + x.homeId} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 py-2 text-sm">
                  <span className="truncate">{name(x.homeId)}</span>
                  <span dir="ltr" className="tabular rounded bg-slate-100 px-2 font-bold">{x.awayScore} - {x.homeScore}</span>
                  <span className="truncate text-left">{name(x.awayId)}</span>
                  <span className="col-span-3 -mt-1 text-center text-[0.6875rem] text-slate-400">
                    {x.date.split('-').reverse().join('.')}{x.competition && ` · ${x.competition}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {record && <p className="mt-1 text-[0.6875rem] text-slate-400">המאזן: {record.of === meetings.length ? `${record.of} המפגשים האחרונים` : `כל ${record.of} המפגשים הידועים, בכל המסגרות`}</p>}
        </section>
      )}
    </>
  );
}

/** A finished match: its highlights video, when one is up. */
function MatchHighlight({ data }: { data: MatchDetailResponse }) {
  const { data: hl } = useApi<HighlightsResponse>('/api/highlights');
  const [open, setOpen] = useState(false);
  const h = hl && highlightFor(data.match, hl.items);
  if (!h) return null;
  return (
    <section className="overflow-hidden rounded-xl bg-white shadow-sm">
      {open ? (
        <HighlightPlayer h={h} />
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center justify-center gap-2 px-4 py-3 text-sm font-bold text-brand-600">
          <span aria-hidden>▶</span> תקציר המשחק
          <span className="text-xs font-normal text-slate-500">· {h.source === 'youtube' ? 'מנהלת הליגות' : 'וואלה ספורט'}</span>
        </button>
      )}
      {open && <div className="pb-2" />}
    </section>
  );
}

function Scoreboard({ data, fav }: { data: MatchDetailResponse; fav: (id: number) => boolean }) {
  const m = data.match;
  const live = m.status === 'live';
  const played = m.home.score !== null && m.away.score !== null;
  const side = (t: typeof m.home, end?: boolean) => (
    <button type="button" onClick={() => openTeam(t.id)} className={`flex min-w-0 flex-1 flex-col items-center gap-1 ${end ? '' : ''}`}>
      <Logo src={t.logo} size={48} />
      <span className="max-w-full truncate text-sm font-bold">{fav(t.id) && '⭐ '}{t.name}</span>
    </button>
  );
  return (
    <div>
      <div className="mb-2 text-center text-xs text-slate-500">
        {COMPS[m.league].name}{m.round ? ` · ${m.round}` : ''}
      </div>
      <div className="flex items-center gap-2">
        {side(m.home)}
        <div className="w-28 shrink-0 text-center">
          {played ? (
            <div dir="ltr" className={`tabular text-4xl font-extrabold ${live ? 'text-live-600' : ''}`}>{m.away.score} - {m.home.score}</div>
          ) : (
            <div className="tabular text-3xl font-extrabold text-slate-500">{fmtTime(m.kickoff)}</div>
          )}
          <div className={`mt-1 text-xs font-bold ${live ? 'text-live-600' : 'text-slate-500'}`}>
            {live ? <span dir="ltr">{m.minute ?? 'חי'}</span> : m.status === 'post' ? 'הסתיים' : fmtDay(jerusalemYmd(new Date(m.kickoff)))}
          </div>
        </div>
        {side(m.away, true)}
      </div>
    </div>
  );
}

const ICON: Record<MatchEvent['type'], string> = { goal: '⚽', own_goal: '⚽', penalty: '⚽', yellow: '', red: '', sub: '', other: '•' };

function EventText({ e }: { e: MatchEvent }) {
  if (e.type === 'sub') {
    return (
      <span className="min-w-0">
        <span className="block truncate"><span className="font-bold text-emerald-600">↑</span> {e.playerIn}</span>
        <span className="block truncate text-xs text-slate-500"><span className="font-bold text-red-500">↓</span> {e.player}</span>
      </span>
    );
  }
  const card = e.type === 'yellow' ? 'bg-yellow-400' : e.type === 'red' ? 'bg-red-500' : null;
  const note = e.type === 'own_goal' ? ' (עצמי)' : e.type === 'penalty' ? ' (פנדל)' : '';
  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${e.type === 'goal' || e.type === 'own_goal' || e.type === 'penalty' ? 'font-bold' : ''}`}>
      {card ? <span className={`inline-block h-3.5 w-2.5 shrink-0 rounded-[2px] ${card}`} /> : <span>{ICON[e.type]}</span>}
      <span className="truncate">{e.player}{note}</span>
    </span>
  );
}

function Timeline({ events }: { events: MatchEvent[] }) {
  return (
    <section className="mb-4">
      <h3 className="mb-1 text-sm font-bold text-slate-700">מהלך המשחק</h3>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white text-sm shadow-sm">
        {events.map((e, i) => (
          <li key={i} className="grid grid-cols-[1fr_3rem_1fr] items-center gap-1 px-3 py-2">
            <div className="flex min-w-0 justify-start">{e.team === 'home' && <EventText e={e} />}</div>
            <div dir="ltr" className="tabular text-center text-xs font-bold text-slate-500">{e.minute}</div>
            <div className="flex min-w-0 justify-end text-left">{e.team === 'away' && <EventText e={e} />}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const STATS: [StatKey, string][] = [
  ['possession', 'החזקת כדור'],
  ['shots', 'בעיטות'],
  ['onTarget', 'בעיטות למסגרת'],
  ['corners', 'קרנות'],
  ['fouls', 'עבירות'],
  ['offsides', 'נבדלים'],
];

/** Team statistics (ESPN for the Premier League, ONE for Ligat Ha'Al): one bar per stat, home on the right. */
function Stats({ stats }: { stats: MatchStats }) {
  const rows = STATS.filter(([k]) => stats[k]);
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1 text-sm font-bold text-slate-700">סטטיסטיקות</h3>
      <ul className="space-y-2.5 rounded-xl bg-white px-4 py-3 shadow-sm">
        {rows.map(([k, label]) => {
          const { home, away } = stats[k]!;
          const pct = (v: number) => (k === 'possession' ? `${Math.round(v)}%` : String(v));
          const share = home + away > 0 ? (home / (home + away)) * 100 : 50;
          return (
            <li key={k}>
              <div className="tabular mb-1 flex items-center justify-between text-sm">
                <span className={`font-bold ${home > away ? 'text-slate-900' : 'text-slate-500'}`}>{pct(home)}</span>
                <span className="text-xs text-slate-500">{label}</span>
                <span className={`font-bold ${away > home ? 'text-slate-900' : 'text-slate-500'}`}>{pct(away)}</span>
              </div>
              <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full">
                <div className="rounded-full bg-brand-500" style={{ width: `${share}%` }} />
                <div className="flex-1 rounded-full bg-slate-300" />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Lineups({ data }: { data: MatchDetailResponse }) {
  const { home, away } = data.lineups;
  if (home.length === 0 && away.length === 0) {
    return (
      <p className="rounded-xl bg-white px-4 py-6 text-center text-sm text-slate-500 shadow-sm">
        {data.match.status === 'pre'
          ? 'ההרכבים עוד לא פורסמו. בדרך כלל הם מופיעים כשעה לפני המשחק.'
          : 'אין הרכבים למשחק הזה.'}
      </p>
    );
  }
  return (
    <section>
      <h3 className="mb-1 text-sm font-bold text-slate-700">הרכבים</h3>
      <div className="grid grid-cols-2 gap-2">
        <TeamLineup name={data.match.home.name} players={home} bench={data.bench?.home} events={data.events.filter((e) => e.team === 'home')} />
        <TeamLineup name={data.match.away.name} players={away} bench={data.bench?.away} events={data.events.filter((e) => e.team === 'away')} />
      </div>
    </section>
  );
}

const ORDER = ['GK', 'DEF', 'MID', 'ATT', 'OTHER'];

function TeamLineup({ name, players, bench = [], events }: {
  name: string;
  players: LineupPlayer[];
  bench?: NonNullable<MatchDetailResponse['bench']>['home'];
  events: MatchEvent[];
}) {
  const sorted = [...players].sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position));
  const subsIn = events.filter((e) => e.type === 'sub' && e.playerIn);
  // Marks next to a name: goals, cards, minute subbed off / on.
  const marks = (n: string) => {
    const out: string[] = [];
    for (const e of events) {
      if ((e.type === 'goal' || e.type === 'penalty') && e.player === n) out.push('⚽');
      if (e.type === 'yellow' && e.player === n) out.push('🟨');
      if (e.type === 'red' && e.player === n) out.push('🟥');
    }
    return out.join('');
  };
  const offAt = (n: string) => events.find((e) => e.type === 'sub' && e.player === n)?.minute;

  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-white shadow-sm">
      <div className="truncate border-b border-slate-100 px-2 py-1.5 text-xs font-bold text-slate-600">{name}</div>
      <ul className="text-sm">
        {sorted.map((p) => (
          <li key={p.id} className="flex items-center gap-1.5 px-2 py-1">
            <span className="tabular w-8 shrink-0 text-center text-xs font-bold text-slate-400">{p.number ?? ''}</span>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="shrink-0 text-[0.6875rem]">{marks(p.name)}</span>
            {offAt(p.name) && <span dir="ltr" className="tabular shrink-0 text-[0.6875rem] text-red-500">↓{offAt(p.name)}</span>}
          </li>
        ))}
      </ul>
      {subsIn.length > 0 && (
        <>
          <div className="border-t border-slate-100 px-2 pt-1.5 text-[0.6875rem] font-bold text-slate-500">נכנסו</div>
          <ul className="pb-1 text-sm">
            {subsIn.map((e, i) => (
              <li key={i} className="flex items-center gap-1.5 px-2 py-1">
                <span dir="ltr" className="tabular w-8 shrink-0 text-center text-[0.6875rem] text-emerald-600">↑{e.minute}</span>
                <span className="min-w-0 flex-1 truncate">{e.playerIn}</span>
                <span className="shrink-0 text-[0.6875rem]">{marks(e.playerIn!)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {bench.length > 0 && (
        <>
          <div className="border-t border-slate-100 px-2 pt-1.5 text-[0.6875rem] font-bold text-slate-500">ספסל</div>
          <ul className="pb-1 text-sm text-slate-500">
            {bench.map((p) => (
              <li key={p.id} className="flex items-center gap-1.5 px-2 py-1">
                <span className="tabular w-8 shrink-0 text-center text-xs font-bold text-slate-400">{p.number ?? ''}</span>
                <span dir="ltr" className="min-w-0 flex-1 truncate text-right">{p.name}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

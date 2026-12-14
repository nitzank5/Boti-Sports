import { useRef, useState } from 'react';
import type { LeagueKey, Match, RoundsResponse } from '../../shared/types';
import { useApi } from '../lib/api';
import { useFavorites } from '../lib/favorites';
import { openMatch } from '../lib/sheets';
import { fmtDay, fmtTime, jerusalemYmd } from '../lib/format';
import { Empty, LoadError, Logo, Skeleton, SourceNotice } from '../components/ui';

/** Matches of one round, with ‹ › navigation. Opens on the current round. */
export default function Rounds({ league }: { league: LeagueKey }) {
  const [round, setRound] = useState<string | null>(null); // null = current round
  const url = `/api/rounds?league=${league}${round ? `&round=${encodeURIComponent(round)}` : ''}`;
  const live = useRef(false);
  const { data, error, stored, reload } = useApi<RoundsResponse>(url, live.current ? 30000 : null);
  live.current = !!data?.matches.some((m) => m.status === 'live');
  const favs = useFavorites();

  // Keep the navigation bar while the next round loads.
  const last = useRef<RoundsResponse | null>(null);
  if (data) last.current = data;
  const nav = data ?? last.current;
  const shown = round ?? nav?.current ?? null;
  const idx = nav && shown ? nav.rounds.indexOf(shown) : -1;
  const go = (i: number) => nav && setRound(nav.rounds[i] === nav.current ? null : nav.rounds[i]);

  // Group by Jerusalem day.
  const days = new Map<string, Match[]>();
  for (const m of data?.matches ?? []) {
    const d = jerusalemYmd(new Date(m.kickoff));
    days.set(d, [...(days.get(d) ?? []), m]);
  }

  return (
    <>
      {nav && nav.rounds.length > 0 && (
        <div className="mb-3 flex items-center gap-2">
          <NavButton label="המחזור הקודם" disabled={idx <= 0} onClick={() => go(idx - 1)}>›</NavButton>
          <div className="flex-1 text-center">
            <div className="font-bold">{shown}</div>
            {shown !== nav.current && nav.current && (
              <button type="button" onClick={() => setRound(null)} className="text-xs font-medium text-sky-700">
                חזרה ל{nav.current}
              </button>
            )}
          </div>
          <NavButton label="המחזור הבא" disabled={idx < 0 || idx >= nav.rounds.length - 1} onClick={() => go(idx + 1)}>‹</NavButton>
        </div>
      )}

      <SourceNotice sources={stored ? undefined : data?.sources} />
      {!data && (error ? <LoadError onRetry={reload} /> : <Skeleton rows={8} />)}
      {data && data.matches.length === 0 && <Empty>אין משחקים להצגה</Empty>}

      {[...days.entries()].map(([day, ms]) => (
        <section key={day} className="mb-3">
          <h2 className="mb-1 text-sm font-bold text-slate-700">{fmtDay(day)}</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl bg-white shadow-sm">
            {ms.map((m) => (
              <ResultRow key={m.id} m={m} favs={favs} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function NavButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-9 w-9 shrink-0 rounded-full bg-white text-xl leading-none font-bold text-slate-700 shadow-sm disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ResultRow({ m, favs }: { m: Match; favs: Set<number> }) {
  const fav = favs.has(m.home.id) || favs.has(m.away.id);
  const isLive = m.status === 'live';
  const played = m.home.score !== null && m.away.score !== null;
  // Winner in bold once the match is over.
  const win = m.status === 'post' && played ? Math.sign(m.home.score! - m.away.score!) : null;
  return (
    <li
      role="button"
      tabIndex={0}
      onClick={() => openMatch(m.id)}
      onKeyDown={(e) => e.key === 'Enter' && openMatch(m.id)}
      className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm active:opacity-60 ${fav ? 'bg-amber-50' : ''}`}
    >
      <Side name={m.home.name} logo={m.home.logo} star={favs.has(m.home.id)} bold={win === 1} />
      <div className="w-16 shrink-0 text-center">
        {played ? (
          // RTL: home score on the right, next to the home team.
          <div dir="ltr" className={`tabular font-extrabold ${isLive ? 'text-live-600' : ''}`}>{m.away.score} - {m.home.score}</div>
        ) : (
          <div className="tabular font-bold text-slate-500">{fmtTime(m.kickoff)}</div>
        )}
        {isLive && <div dir="ltr" className="tabular text-[0.6875rem] font-bold text-live-600">{m.minute ?? 'חי'}</div>}
      </div>
      <Side name={m.away.name} logo={m.away.logo} star={favs.has(m.away.id)} bold={win === -1} end />
    </li>
  );
}

function Side({ name, logo, star, bold, end }: { name: string; logo: string | null; star: boolean; bold: boolean; end?: boolean }) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${end ? 'flex-row-reverse text-left' : ''}`}>
      <Logo src={logo} size={20} />
      <span className={`truncate ${bold ? 'font-bold' : 'font-medium'}`}>{star && '⭐ '}{name}</span>
    </div>
  );
}

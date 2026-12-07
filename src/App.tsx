import { useEffect, useState } from 'react';
import Today from './screens/Today';
import Broadcasts from './screens/Broadcasts';
import Standings from './screens/Standings';
import News from './screens/News';
import TeamSheet from './components/TeamSheet';

const TABS = [
  { id: 'today', label: 'היום', icon: '⚽' },
  { id: 'tv', label: 'שידורים', icon: '📺' },
  { id: 'tables', label: 'טבלאות', icon: '📊' },
  { id: 'news', label: 'חדשות', icon: '📰' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const fromHash = (): TabId => {
  const h = location.hash.slice(1);
  return (TABS.find((t) => t.id === h)?.id ?? 'today') as TabId;
};

export default function App() {
  const [tab, setTab] = useState<TabId>(fromHash);
  useEffect(() => {
    const on = () => setTab(fromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (id: TabId) => {
    history.replaceState(null, '', `#${id}`);
    setTab(id);
    window.scrollTo(0, 0);
  };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl">
      <main className="pt-safe px-3 pb-24">
        <div className="h-3" />
        {tab === 'today' && <Today />}
        {tab === 'tv' && <Broadcasts />}
        {tab === 'tables' && <Standings />}
        {tab === 'news' && <News />}
      </main>
      <TeamSheet />
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => go(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-medium ${
                tab === t.id ? 'text-emerald-700' : 'text-slate-500'
              }`}
            >
              <span className={`text-xl ${tab === t.id ? '' : 'opacity-60 grayscale'}`} aria-hidden>
                {t.icon}
              </span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}


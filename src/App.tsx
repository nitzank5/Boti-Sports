import { useEffect, useState } from 'react';
import Today from './screens/Today';
import Broadcasts from './screens/Broadcasts';
import Standings from './screens/Standings';
import News from './screens/News';
import SheetHost from './components/SheetHost';
import { NewsIcon, TableIcon, TodayIcon, TvIcon } from './components/icons';
import { prefetch } from './lib/api';

const TABS = [
  { id: 'today', label: 'משחקים', Icon: TodayIcon },
  { id: 'tv', label: 'שידורים', Icon: TvIcon },
  { id: 'tables', label: 'טבלאות', Icon: TableIcon },
  { id: 'news', label: 'חדשות', Icon: NewsIcon },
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
  // Once the first screen is up, warm the other tabs (same URLs and saved choices they use).
  useEffect(() => {
    const t = setTimeout(() => {
      const ls = (k: string, d: string) => localStorage.getItem(k) || d;
      const league = ls('table-league', 'isr');
      const urls: Record<TabId, string> = {
        today: '/api/today',
        tv: '/api/broadcasts',
        tables: ls('table-view', 'table') === 'rounds' ? `/api/rounds?league=${league}` : `/api/standings?league=${league}`,
        news: `/api/news?league=${ls('news-league', 'all')}`,
      };
      const first = fromHash();
      prefetch(TABS.map((x) => x.id).filter((id) => id !== first).map((id) => urls[id]));
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  const go = (id: TabId) => {
    // Tapping the open tab again scrolls back to the top (as in iOS apps).
    if (id === tab) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    history.replaceState(null, '', `#${id}`);
    setTab(id);
    window.scrollTo(0, 0);
  };

  return (
    <div className="mx-auto min-h-dvh max-w-2xl overflow-x-clip">
      <main className="pt-safe px-3 pb-24">
        <div className="h-3" />
        {tab === 'today' && <Today />}
        {tab === 'tv' && <Broadcasts />}
        {tab === 'tables' && <Standings />}
        {tab === 'news' && <News />}
      </main>
      {/* Covers the status bar area, so sticky bars don't show content scrolling behind the clock. */}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-20 bg-page" style={{ height: 'env(safe-area-inset-top)' }} />
      <SheetHost />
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
              <t.Icon size={25} strong={tab === t.id} />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}


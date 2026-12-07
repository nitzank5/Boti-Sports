import { TEAMS } from '../../shared/teams';
import { useFavorites } from '../lib/favorites';
import { openSheet } from '../lib/sheets';
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme';
import { BackChevron } from './icons';
import { SheetFrame } from './Sheet';
import { Segmented } from './ui';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'auto', label: 'אוטומטי' },
  { value: 'light', label: 'בהיר' },
  { value: 'dark', label: 'כהה' },
];

export default function SettingsSheet() {
  const theme = useThemePref();
  const favs = useFavorites();
  const names = TEAMS.filter((t) => favs.has(t.id)).map((t) => t.name);

  return (
    <SheetFrame label="הגדרות" title={<h2 className="text-2xl font-extrabold">הגדרות</h2>}>
      <h3 className="mb-1 text-sm font-bold text-slate-700">מראה</h3>
      <Segmented value={theme} onChange={setThemePref} options={THEMES} />
      <p className="-mt-1 mb-5 text-xs text-slate-500">"אוטומטי" עובר לכהה ולבהיר יחד עם הגדרות הטלפון.</p>

      <h3 className="mb-1 text-sm font-bold text-slate-700">הקבוצות שלי</h3>
      <button
        type="button"
        onClick={() => openSheet({ kind: 'favorites' })}
        className="flex w-full items-center gap-2 rounded-xl bg-white px-3 py-3 text-right shadow-sm"
      >
        <span className="text-lg">⭐</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{names.length > 0 ? `${names.length} קבוצות` : 'בחירת קבוצות'}</span>
          {names.length > 0 && <span className="block truncate text-xs text-slate-500">{names.join(', ')}</span>}
        </span>
        <span className="rotate-180 text-slate-400"><BackChevron size={18} /></span>
      </button>
      <p className="mt-1 text-xs text-slate-500">הקבוצות מודגשות במשחקים, בטבלאות ובחדשות.</p>
    </SheetFrame>
  );
}

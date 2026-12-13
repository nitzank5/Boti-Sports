import { useState } from 'react';
import { MAX_CALENDAR_TEAMS, TEAMS } from '../../shared/teams';
import { joinWithCode, useAccount } from '../lib/account';
import { useFavorites } from '../lib/favorites';
import { openSheet } from '../lib/sheets';
import { setFontSize, useFontSize, type FontSize } from '../lib/fontSize';
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme';
import { BackChevron } from './icons';
import { SheetFrame } from './Sheet';
import { Segmented } from './ui';

const THEMES: { value: ThemePref; label: string }[] = [
  { value: 'auto', label: 'אוטומטי' },
  { value: 'light', label: 'בהיר' },
  { value: 'dark', label: 'כהה' },
];

const SIZES: { value: FontSize; label: string }[] = [
  { value: 'normal', label: 'רגיל' },
  { value: 'large', label: 'גדול' },
  { value: 'xlarge', label: 'גדול מאוד' },
];

export default function SettingsSheet() {
  const theme = useThemePref();
  const fontSize = useFontSize();
  const favs = useFavorites();
  const names = TEAMS.filter((t) => favs.has(t.id)).map((t) => t.name);

  return (
    <SheetFrame label="הגדרות" title={<h2 className="text-2xl font-extrabold">הגדרות</h2>}>
      <h3 className="mb-1 text-sm font-bold text-slate-700">מראה</h3>
      <Segmented value={theme} onChange={setThemePref} options={THEMES} />
      <p className="-mt-1 mb-5 text-xs text-slate-500">"אוטומטי" עובר לכהה ולבהיר יחד עם הגדרות הטלפון.</p>

      <h3 className="mb-1 text-sm font-bold text-slate-700">גודל טקסט</h3>
      <Segmented value={fontSize} onChange={setFontSize} options={SIZES} />
      <p className="-mt-1 mb-5 text-xs text-slate-500">חל על כל האתר, במכשיר הזה בלבד.</p>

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

      <CalendarSection favs={favs} />
      <SyncSection />
    </SheetFrame>
  );
}

/** Same preferences on the phone and the computer: show this device's code, or type another's. */
function SyncSection() {
  const { available, code } = useAccount();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  if (available !== true || !code) return null; // server storage not set up: nothing to offer

  const join = async () => {
    setBusy(true);
    setMsg(null);
    const err = await joinWithCode(input);
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: 'מסונכרן. ההעדפות מהמכשיר השני הועתקו לכאן.' });
    if (!err) setInput('');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the code is on screen anyway */
    }
  };

  return (
    <>
      <h3 className="mt-6 mb-1 text-sm font-bold text-slate-700">סנכרון בין מכשירים</h3>
      <div className="rounded-xl bg-white p-3 shadow-sm">
        <div className="text-xs text-slate-500">הקוד של המכשיר הזה</div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span dir="ltr" className="tabular text-2xl font-extrabold tracking-widest">{code}</span>
          <button type="button" onClick={copy} className="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-medium">
            {copied ? 'הועתק ✓' : 'העתקה'}
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">במכשיר השני: הגדרות ← להקליד את הקוד הזה. הקבוצות והמראה יהיו זהים בשניהם.</p>

        <div className="mt-3 border-t border-slate-100 pt-3">
          <label htmlFor="sync-code" className="text-xs text-slate-500">יש לך קוד ממכשיר אחר?</label>
          <div className="mt-1 flex gap-2">
            <input
              id="sync-code"
              dir="ltr"
              value={input}
              onChange={(e) => setInput(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              autoCapitalize="characters"
              autoComplete="off"
              maxLength={9}
              className="tabular min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-lg tracking-widest outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              disabled={busy || input.replace(/[^A-Z0-9]/g, '').length !== 8}
              onClick={join}
              className="rounded-lg bg-emerald-600 px-4 text-sm font-bold text-[#fff] disabled:opacity-40"
            >
              {busy ? '…' : 'סנכרון'}
            </button>
          </div>
          {msg && <p className={`mt-2 text-xs ${msg.ok ? 'text-emerald-700' : 'text-red-600'}`}>{msg.text}</p>}
          <p className="mt-1 text-[0.6875rem] text-slate-400">ההעדפות במכשיר הזה יוחלפו בהעדפות של המכשיר השני.</p>
        </div>
      </div>
    </>
  );
}

/** Subscribe to a calendar of the favourite teams' matches (updates itself when times change). */
function CalendarSection({ favs }: { favs: Set<number> }) {
  const [copied, setCopied] = useState(false);
  if (favs.size === 0) return null;
  const ids = [...favs].sort((a, b) => a - b).slice(0, MAX_CALENDAR_TEAMS);
  const path = `${location.host}/api/calendar.ics?teams=${ids.join(',')}`;
  const webcal = `webcal://${path}`;
  const https = `https://${path}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(https);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  const btn = 'flex-1 rounded-lg bg-slate-100 px-2 py-2 text-center text-sm font-medium active:opacity-60';
  return (
    <>
      <h3 className="mt-6 mb-1 text-sm font-bold text-slate-700">יומן משחקים</h3>
      <div className="rounded-xl bg-white p-3 shadow-sm">
        <p className="text-sm">כל המשחקים של הקבוצות שלך ביומן של הטלפון או המחשב. מועד שמשתנה מתעדכן ביומן לבד.</p>
        <div className="mt-3 flex gap-2">
          <a href={webcal} className={btn}>אייפון / Mac</a>
          <a href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener noreferrer" className={btn}>
            Google
          </a>
          <button type="button" onClick={copy} className={btn}>{copied ? 'הועתק ✓' : 'העתקת קישור'}</button>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          היומן מתעדכן כל כמה שעות. אם תשנה את הקבוצות שלך, צריך להוסיף את היומן מחדש.
          {favs.size > MAX_CALENDAR_TEAMS && ` נכללות עד ${MAX_CALENDAR_TEAMS} קבוצות.`}
        </p>
      </div>
    </>
  );
}

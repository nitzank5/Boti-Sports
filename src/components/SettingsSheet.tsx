import { useEffect, useState } from 'react';
import type { PushInfo, PushOpts } from '../../shared/push';
import { REMIND_CHOICES, wantsKind, type PushKind } from '../../shared/push';
import { MAX_CALENDAR_TEAMS, TEAMS } from '../../shared/teams';
import { joinWithCode, useAccount } from '../lib/account';
import { useFavorites } from '../lib/favorites';
import { openSheet } from '../lib/sheets';
import { setFontSize, useFontSize, type FontSize } from '../lib/fontSize';
import { setThemePref, useThemePref, type ThemePref } from '../lib/theme';
import { deviceId, disablePush, enablePush, getPushInfo, pushSupport, sendTestPush, setPushOpts, usePush } from '../lib/push';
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

      <PushSection favs={favs} />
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
              className="tabular min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-lg tracking-widest outline-none focus:border-brand-500"
            />
            <button
              type="button"
              disabled={busy || input.replace(/[^A-Z0-9]/g, '').length !== 8}
              onClick={join}
              className="rounded-lg bg-brand-600 px-4 text-sm font-bold text-[#fff] disabled:opacity-40"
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

const TOGGLES: { key: Exclude<keyof PushOpts, 'remind' | 'muted'>; label: string }[] = [
  { key: 'lineup', label: 'ההרכבים פורסמו' },
  { key: 'goals', label: 'גול' },
  { key: 'reds', label: 'כרטיס אדום' },
  { key: 'final', label: 'סיום משחק' },
  { key: 'news', label: 'חדשות על הקבוצות שלי' },
  { key: 'highlights', label: 'תקציר המשחק עלה' },
  { key: 'digest', label: 'סיכום בוקר (08:30): מי משחק היום' },
];

/** Push notifications for the favourite teams, on this device. */
function PushSection({ favs }: { favs: Set<number> }) {
  const favCount = favs.size;
  const { on, permission, opts } = usePush();
  const support = pushSupport();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [info, setInfo] = useState<PushInfo | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  useEffect(() => {
    if (on) void getPushInfo().then(setInfo);
    if (on) void deviceId().then(setDevice);
  }, [on]);
  const notifierUp = !!info?.notifierLastRun && Date.now() - info.notifierLastRun < 5 * 60_000;

  const turnOn = async () => {
    setBusy(true);
    setMsg(null);
    const r = await enablePush();
    setBusy(false);
    if (r === 'denied') setMsg('ההתראות חסומות. אפשר לאשר אותן בהגדרות הטלפון ← התראות.');
    if (r === 'error') setMsg('לא הצלחתי להפעיל. נסה שוב בעוד רגע.');
  };
  const test = async () => {
    setMsg(null);
    const r = await sendTestPush();
    setMsg(r === 'ok' ? 'נשלחה התראת בדיקה. היא אמורה להגיע תוך כמה שניות.' : r === 'too-soon' ? 'רגע, אפשר שוב בעוד כמה שניות.' : 'השליחה נכשלה. נסה לכבות ולהפעיל מחדש.');
  };
  const change = (p: Partial<PushOpts>) => void setPushOpts({ ...opts, ...p });

  return (
    <>
      <h3 className="mt-6 mb-1 text-sm font-bold text-slate-700">התראות</h3>
      <div className="rounded-xl bg-white p-3 shadow-sm">
        {support === 'ios-install' && (
          <p className="text-sm">
            באייפון אפשר לקבל התראות רק מהאפליקציה שבמסך הבית: בספארי ← כפתור השיתוף ← <b>הוספה למסך הבית</b>, ואז לפתוח את Nitzo Sports משם ולחזור לכאן.
          </p>
        )}
        {support === 'unsupported' && <p className="text-sm">הדפדפן הזה לא תומך בהתראות.</p>}
        {support === 'ok' && !on && (
          <>
            <p className="text-sm">
              תזכורת לפני משחק, הרכבים, גולים, כרטיס אדום, סיום וחדשות — על הקבוצות שלך{favCount > 0 ? ` (${favCount})` : ''}.
            </p>
            {permission === 'denied' ? (
              <p className="mt-2 text-xs text-red-600">ההתראות חסומות לאתר הזה. אפשר לאשר אותן בהגדרות הטלפון (או הדפדפן) ← התראות.</p>
            ) : (
              <button type="button" disabled={busy} onClick={turnOn} className="mt-3 w-full rounded-xl bg-brand-600 py-2.5 text-sm font-bold text-[#fff] disabled:opacity-50">
                {busy ? '…' : '🔔 הפעלת התראות במכשיר הזה'}
              </button>
            )}
          </>
        )}
        {support === 'ok' && on && (
          <>
            {favCount === 0 && <p className="mb-2 text-xs text-red-600">לא נבחרו קבוצות, אז אין על מה להתריע. בחר קבוצות למעלה.</p>}
            <label className="flex items-center justify-between gap-2 py-1.5 text-sm">
              <span>תזכורת לפני משחק</span>
              <select
                value={opts.remind}
                onChange={(e) => change({ remind: Number(e.target.value) })}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm"
              >
                {REMIND_CHOICES.map((n) => (
                  <option key={n} value={n}>{n === 0 ? 'בלי' : n === 60 ? 'שעה לפני' : `${n} דק׳ לפני`}</option>
                ))}
              </select>
            </label>
            {TOGGLES.map((t) => (
              <label key={t.key} className="flex items-center justify-between gap-2 border-t border-slate-100 py-1.5 text-sm">
                <span>{t.label}</span>
                <input type="checkbox" checked={opts[t.key]} onChange={(e) => change({ [t.key]: e.target.checked })} className="h-5 w-5 accent-brand-600" />
              </label>
            ))}
            {opts.news && <p className="text-[0.6875rem] text-slate-400">חדשות: עד 6 ביום, לא בין 23:00 ל-07:00, וכתבה שמופיעה בכמה אתרים — פעם אחת.</p>}
            {favCount > 1 && <PerTeam favs={favs} opts={opts} onChange={change} />}
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={test} className="flex-1 rounded-lg bg-slate-100 py-2 text-sm font-medium">שליחת התראת בדיקה</button>
              <button type="button" onClick={() => void disablePush()} className="rounded-lg px-3 py-2 text-sm text-slate-500">כיבוי</button>
            </div>
            {info && !notifierUp && (
              <p className="mt-2 text-xs text-amber-700">שרת ההתראות עוד לא פעיל: התראת בדיקה תעבוד, תזכורות וגולים עוד לא.</p>
            )}
            {device && <p className="mt-2 text-[0.6875rem] text-slate-400">מזהה מכשיר: <span className="select-all font-mono" dir="ltr">{device}</span></p>}
          </>
        )}
        {msg && <p className="mt-2 text-xs text-slate-600">{msg}</p>}
      </div>
      {support === 'ok' && <p className="mt-1 text-xs text-slate-500">במכשיר הזה בלבד. בכל מכשיר מפעילים בנפרד.</p>}
    </>
  );
}

const KIND_LABEL: Record<PushKind, string> = { remind: 'תזכורת', lineup: 'הרכב', goals: 'גול', reds: 'אדום', final: 'סיום', news: 'חדשות', highlights: 'תקציר' };

/** Per team: tap a kind to switch it off (or back on) for that team only. */
function PerTeam({ favs, opts, onChange }: { favs: Set<number>; opts: PushOpts; onChange: (p: Partial<PushOpts>) => void }) {
  const [open, setOpen] = useState(() => Object.keys(opts.muted).length > 0);
  const teams = TEAMS.filter((t) => favs.has(t.id));
  const kinds = (Object.keys(KIND_LABEL) as PushKind[]).filter((k) => (k === 'remind' ? opts.remind > 0 : opts[k]));
  const toggle = (team: number, kind: PushKind) => {
    const cur = opts.muted[String(team)] ?? [];
    const next = cur.includes(kind) ? cur.filter((k) => k !== kind) : [...cur, kind];
    const muted = { ...opts.muted };
    if (next.length > 0) muted[String(team)] = next;
    else delete muted[String(team)];
    onChange({ muted });
  };
  return (
    <div className="mt-2 border-t border-slate-100 pt-2">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between text-sm font-medium" aria-expanded={open}>
        <span>הגדרה לפי קבוצה</span>
        <span className={`text-slate-400 transition-transform ${open ? '-rotate-90' : 'rotate-180'}`}><BackChevron size={16} /></span>
      </button>
      {open && (
        <>
          <p className="mt-1 text-[0.6875rem] text-slate-400">לחיצה מכבה סוג התראה לקבוצה אחת בלבד. במשחק בין שתי קבוצות שלך, מספיק שאחת מהן מסומנת.</p>
          <ul className="mt-1 divide-y divide-slate-100">
            {teams.map((t) => (
              <li key={t.id} className="py-2">
                <div className="mb-1.5 text-sm font-bold">{t.name}</div>
                <div className="flex flex-wrap gap-1.5">
                  {kinds.map((k) => {
                    const on = wantsKind(opts, t.id, k);
                    return (
                      <button
                        key={k}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggle(t.id, k)}
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${on ? 'bg-brand-600 text-[#fff]' : 'bg-slate-100 text-slate-400 line-through'}`}
                      >
                        {KIND_LABEL[k]}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

import { useState } from 'react';
import { dismissInstall, dismissPushInvite, promptInstall, useInstallInvite } from '../lib/install';
import { usePush } from '../lib/push';
import { openSheet } from '../lib/sheets';

/** Invite to install the site as an app (from the second visit), then to turn on notifications. */
export default function InstallCard() {
  const push = usePush();
  const invite = useInstallInvite(push.on);
  const [closed, setClosed] = useState(false);
  if (!invite || closed) return null;
  const close = () => {
    if (invite === 'push') dismissPushInvite();
    else dismissInstall();
    setClosed(true);
  };

  return (
    <section className="relative mb-3 rounded-xl bg-white p-3 pe-9 shadow-sm">
      <button type="button" onClick={close} aria-label="סגירה" className="absolute end-1.5 top-1.5 grid h-8 w-8 place-items-center text-lg text-slate-400">
        ×
      </button>
      {invite === 'push' ? (
        <>
          <div className="text-sm font-bold">🔔 רוצה התראות על הקבוצות שלך?</div>
          <p className="mt-0.5 text-xs text-slate-500">שערים, תחילת משחק והרכבים, ישר לטלפון.</p>
          <button type="button" onClick={() => (openSheet({ kind: 'settings' }), close())} className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-bold text-white">
            להפעלת התראות
          </button>
        </>
      ) : (
        <>
          <div className="text-sm font-bold">📲 להתקין את Nitzo Sports במסך הבית</div>
          <p className="mt-0.5 text-xs text-slate-500">
            נפתח כמו אפליקציה, בלי סרגל הדפדפן{invite === 'ios' ? ', ורק כך אפשר לקבל התראות באייפון' : ''}.
          </p>
          {invite === 'ios' ? (
            <ol className="mt-2 space-y-1 text-sm">
              <li>1. לחצו על כפתור השיתוף <span aria-hidden className="inline-block rounded border border-slate-300 px-1 text-xs">⬆︎</span> בסרגל של ספארי</li>
              <li>2. בחרו "הוספה למסך הבית" <span aria-hidden className="inline-block rounded border border-slate-300 px-1 text-xs">＋</span></li>
              <li>3. פתחו מהאייקון החדש והפעילו התראות בהגדרות</li>
            </ol>
          ) : (
            <button type="button" onClick={() => void promptInstall()} className="mt-2 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-bold text-white">
              התקנה
            </button>
          )}
        </>
      )}
    </section>
  );
}

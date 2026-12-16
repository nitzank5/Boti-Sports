import type { ReactNode } from 'react';
import { closeSheet } from '../lib/sheets';
import { shareToWhatsApp } from '../lib/share';
import { BackChevron } from './icons';

/** iOS-style full-screen page: "‹ חזרה" at the top right, title, optional actions on the left. */
export function SheetFrame({ title, label, actions, children }: { title: ReactNode; label: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="sheet-in pt-safe fixed inset-0 z-30 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label={label}>
      <div className="mx-auto w-full max-w-2xl px-3">
        <div className="flex h-11 items-center justify-between">
          <button type="button" onClick={closeSheet} className="-mr-1 flex items-center gap-0.5 py-2 pl-2 text-base font-medium text-brand-700">
            <BackChevron size={22} />
            חזרה
          </button>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
        <div className="pb-2">{title}</div>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="pb-safe mx-auto w-full max-w-2xl px-3 pb-6">{children}</div>
      </div>
    </div>
  );
}

/** Green pill in a sheet's header: opens WhatsApp with a ready-made message. */
export function WhatsAppButton({ text }: { text: string }) {
  return (
    <button
      type="button"
      onClick={() => shareToWhatsApp(text)}
      aria-label="שיתוף בוואטסאפ"
      className="flex h-9 items-center gap-1.5 rounded-full bg-[#25D366] px-3 text-sm font-bold text-[#fff] shadow-sm active:opacity-70"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3.5 20.5l1.3-4.2A8.5 8.5 0 1 1 8 19.4z" />
        <path d="M9 9.2c0 3 2.6 5.8 5.8 5.8l1.2-1.3-1.7-1-1 .7a4.6 4.6 0 0 1-2.6-2.6l.7-1-1-1.7z" fill="currentColor" strokeWidth="1" />
      </svg>
      שיתוף
    </button>
  );
}

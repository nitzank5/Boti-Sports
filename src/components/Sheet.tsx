import type { ReactNode } from 'react';
import { closeSheet } from '../lib/sheets';
import { BackChevron } from './icons';

/** iOS-style full-screen page: "‹ חזרה" at the top right, title, optional actions on the left. */
export function SheetFrame({ title, label, actions, children }: { title: ReactNode; label: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="sheet-in pt-safe fixed inset-0 z-30 flex flex-col bg-page" role="dialog" aria-modal="true" aria-label={label}>
      <div className="mx-auto w-full max-w-2xl px-3">
        <div className="flex h-11 items-center justify-between">
          <button type="button" onClick={closeSheet} className="-mr-1 flex items-center gap-0.5 py-2 pl-2 text-base font-medium text-emerald-700">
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

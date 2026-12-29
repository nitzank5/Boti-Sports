import type { ReactNode } from 'react';
import type { SourceStatus } from '../../shared/types';
import { fmtAgo, fmtTime } from '../lib/format';
import { useNow } from '../lib/api';
import { openSheet } from '../lib/sheets';
import { SettingsIcon } from './icons';

export function UpdatedAgo({
  iso,
  loading,
  error,
  onRefresh,
}: {
  iso?: string;
  loading?: boolean;
  error?: string | null;
  onRefresh?: () => void;
}) {
  const now = useNow();
  if (error && iso) {
    return (
      <button type="button" onClick={onRefresh} className="text-xs font-medium text-amber-700" aria-label="רענון">
        ↻ אין חיבור<span className="hidden min-[360px]:inline"> · מידע {fmtAgo(iso, now)}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onRefresh}
      className="flex items-center gap-1 text-xs text-slate-500 active:text-slate-800"
      aria-label="רענון"
    >
      <span className={loading ? 'animate-spin' : ''} aria-hidden>
        ↻
      </span>
      {/* On a narrow screen (or large text) the arrow alone, so the screen's title keeps its room. */}
      <span className="hidden whitespace-nowrap min-[360px]:inline">
        {iso ? (fmtAgo(iso, now) === 'עכשיו' ? 'עודכן עכשיו' : `עודכן ${fmtAgo(iso, now)}`) : 'טוען…'}
      </span>
    </button>
  );
}

/** Small notice for failed sources only. Renders nothing when all is well. */
export function SourceNotice({ sources }: { sources?: SourceStatus[] }) {
  const bad = (sources ?? []).filter((s) => !s.ok);
  if (bad.length === 0) return null;
  return (
    <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
      {bad.map((s) => (
        <div key={s.label}>
          {s.stale && s.fetchedAt
            ? `${s.label}: המקור ${s.error === 'slow' ? 'איטי' : 'לא זמין'} כרגע, מוצג מידע מ-${fmtTime(s.fetchedAt)}`
            : `${s.label}: המקור לא זמין כרגע`}
        </div>
      ))}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="mb-3 flex gap-1 rounded-xl bg-slate-200/70 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-sm font-medium transition ${
            o.value === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-12 text-center text-sm text-slate-500">{children}</div>;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-12 text-center text-sm text-slate-600">
      לא הצלחנו לטעון את הנתונים.
      <button type="button" onClick={onRetry} className="mr-2 font-medium text-brand-700 underline">
        נסו שוב
      </button>
    </div>
  );
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-200/70" />
      ))}
    </div>
  );
}

export function Logo({ src, size = 20, width }: { src: string | null; size?: number; width?: number }) {
  const style = { width: width ?? size, height: size };
  if (!src) return <span style={style} className="inline-block shrink-0" />;
  return <img src={src} alt="" loading="lazy" className="shrink-0 object-contain" style={style} />;
}

export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <header className="mb-3 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <img src="/icons/icon.svg" alt="Nitzo Sports" width={30} height={30} className="h-[1.875rem] w-[1.875rem] shrink-0" />
        <h1 className="truncate text-2xl font-extrabold">{title}</h1>
      </div>
      <div className="flex items-center gap-2">
        {right}
        <button
          type="button"
          onClick={() => openSheet({ kind: 'settings' })}
          aria-label="הגדרות"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-slate-600 shadow-sm"
        >
          <SettingsIcon size={20} />
        </button>
      </div>
    </header>
  );
}

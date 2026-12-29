import type { Result } from '../../shared/form';

export const RESULT_STYLE: Record<Result, { label: string; cls: string }> = {
  W: { label: 'נ', cls: 'bg-emerald-600 text-white' },
  D: { label: 'ת', cls: 'bg-slate-400 text-white' },
  L: { label: 'ה', cls: 'bg-red-500 text-white' },
};

/** Recent results as coloured dots, oldest first (so the newest is on the left). */
export default function FormDots({ results, size = 7 }: { results: Result[]; size?: 6 | 7 }) {
  const box = size === 7 ? 'h-7 w-7 text-xs' : 'h-6 w-6 text-[0.6875rem]';
  return (
    <div className="flex gap-1">
      {results.map((r, i) => (
        <span key={i} className={`flex items-center justify-center rounded-full font-bold ${box} ${RESULT_STYLE[r].cls}`}>
          {RESULT_STYLE[r].label}
        </span>
      ))}
    </div>
  );
}

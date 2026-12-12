// Text size: normal / large / x-large. Scales the root font size, so everything sized in rem
// (all of Tailwind's text and spacing) grows together. Per device on purpose (a phone and a
// computer need different sizes), so it is not synced.
// The first paint is handled by the inline script in index.html; keep the two in sync.
import { useSyncExternalStore } from 'react';

export type FontSize = 'normal' | 'large' | 'xlarge';
export const FONT_SIZES: FontSize[] = ['normal', 'large', 'xlarge'];
const SCALE: Record<FontSize, string> = { normal: '', large: '112.5%', xlarge: '120%' };
const KEY = 'font-size';
const listeners = new Set<() => void>();

const read = (): FontSize => {
  const v = localStorage.getItem(KEY);
  return v === 'large' || v === 'xlarge' ? v : 'normal';
};
let size = read();

export function setFontSize(s: FontSize) {
  size = s;
  if (s === 'normal') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, s);
  document.documentElement.style.fontSize = SCALE[s];
  listeners.forEach((l) => l());
}

/** normal -> large -> x-large -> normal */
export const nextFontSize = () => setFontSize(FONT_SIZES[(FONT_SIZES.indexOf(size) + 1) % FONT_SIZES.length]);

export const useFontSize = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => size,
  );

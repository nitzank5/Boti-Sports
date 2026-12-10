// Theme choice: auto (follow the phone) / light / dark. Applied as <html data-theme>.
// The first paint is handled by the inline script in index.html; keep the two in sync.
import { useSyncExternalStore } from 'react';
import { markPrefsChanged } from './prefsClock';

export type ThemePref = 'auto' | 'light' | 'dark';
const KEY = 'theme';
const mq = matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

const read = (): ThemePref => {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' ? v : 'auto';
};
let pref = read();

function apply() {
  const dark = pref === 'dark' || (pref === 'auto' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#020617' : '#f1f5f9');
}
mq.addEventListener('change', apply);

export const getThemePref = () => pref;

export function setThemePref(p: ThemePref, fromSync = false) {
  pref = p;
  if (!fromSync) markPrefsChanged();
  if (p === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, p);
  apply();
  listeners.forEach((l) => l());
}

export const useThemePref = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => pref,
  );

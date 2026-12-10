// When preferences last changed on THIS device (favorites, theme). Used to decide which copy
// wins against the server's, and to tell the sync code that something needs saving.
const KEY = 'prefs-updated';
export const PREFS_CHANGED = 'prefs-changed';

export const prefsUpdatedAt = () => Number(localStorage.getItem(KEY) || 0);
export const setPrefsUpdatedAt = (t: number) => localStorage.setItem(KEY, String(t));

export function markPrefsChanged() {
  setPrefsUpdatedAt(Date.now());
  window.dispatchEvent(new Event(PREFS_CHANGED));
}

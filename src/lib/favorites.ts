// Favorite teams (ONE team ids), stored in localStorage, shared across screens.
import { useSyncExternalStore } from 'react';
import { markPrefsChanged } from './prefsClock';

const KEY = 'fav-teams';
const listeners = new Set<() => void>();

function read(): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

let snapshot = read();
let set = new Set(snapshot);

function write(ids: number[], fromSync = false) {
  localStorage.setItem(KEY, JSON.stringify(ids));
  if (!fromSync) markPrefsChanged();
  snapshot = ids;
  set = new Set(ids);
  listeners.forEach((l) => l());
}

// Other tabs.
window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    snapshot = read();
    set = new Set(snapshot);
    listeners.forEach((l) => l());
  }
});

/** Replace the whole list with the copy saved on the server (does not count as a local change). */
export function setFavoritesFromSync(ids: number[]) {
  write(ids, true);
}

export const getFavorites = () => snapshot;

export function toggleFavorite(id: number) {
  write(set.has(id) ? snapshot.filter((x) => x !== id) : [...snapshot, id]);
}

/** Set of favorite team ids (re-renders on change). */
export function useFavorites(): Set<number> {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => set,
  );
}

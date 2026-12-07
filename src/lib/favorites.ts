// Favorite teams (ONE team ids), stored in localStorage, shared across screens.
import { useSyncExternalStore } from 'react';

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

function write(ids: number[]) {
  localStorage.setItem(KEY, JSON.stringify(ids));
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

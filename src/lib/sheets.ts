// Full-screen sheets (team squad, settings, my teams) stacked on browser history,
// so both the on-screen "חזרה" button and the phone's Back button close the top one.
import { useSyncExternalStore } from 'react';
import type { NewsItem } from '../../shared/types';
import { TEAMS } from '../../shared/teams';

export type Sheet = { kind: 'team'; id: number } | { kind: 'match'; id: number } | { kind: 'article'; item: NewsItem } | { kind: 'settings' } | { kind: 'favorites' };

const listeners = new Set<() => void>();
const fromState = (s: unknown): Sheet | null => (s as { sheet?: Sheet } | null)?.sheet ?? null;
let current: Sheet | null = fromState(history.state);
const notify = () => listeners.forEach((l) => l());

window.addEventListener('popstate', (e) => {
  current = fromState(e.state);
  notify();
});

export function openSheet(sheet: Sheet) {
  history.pushState({ sheet }, '', location.hash || '#');
  current = sheet;
  notify();
}

export function closeSheet() {
  if (fromState(history.state)) history.back(); // popstate shows the sheet below, or none
  else {
    current = null;
    notify();
  }
}

const KNOWN = new Set(TEAMS.map((t) => t.id));
/** Only teams of the 3 leagues have a squad page. */
export const hasTeamPage = (id: number) => KNOWN.has(id);
export const openTeam = (id: number) => hasTeamPage(id) && openSheet({ kind: 'team', id });
export const openArticle = (item: NewsItem) => openSheet({ kind: 'article', item });
export const openMatch = (id: number) => openSheet({ kind: 'match', id });

export const useSheet = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );

// Which team's squad sheet is open. Uses a history entry so the phone's Back button closes it.
import { useSyncExternalStore } from 'react';
import { TEAMS } from '../../shared/teams';

const listeners = new Set<() => void>();
let current: number | null = (history.state as { team?: number } | null)?.team ?? null;
const notify = () => listeners.forEach((l) => l());

window.addEventListener('popstate', (e) => {
  current = (e.state as { team?: number } | null)?.team ?? null;
  notify();
});

const KNOWN = new Set(TEAMS.map((t) => t.id));
/** Only teams of the 3 leagues have a squad page. */
export const hasTeamPage = (id: number) => KNOWN.has(id);

export function openTeam(id: number) {
  if (!hasTeamPage(id) || current === id) return;
  if (current === null) history.pushState({ team: id }, '', location.hash || '#');
  else history.replaceState({ team: id }, '', location.hash || '#');
  current = id;
  notify();
}

export function closeTeam() {
  if (current === null) return;
  if ((history.state as { team?: number } | null)?.team != null) history.back(); // popstate clears it
  else {
    current = null;
    notify();
  }
}

export const useOpenTeam = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
  );

// Sync of preferences between devices, without sign-in.
// Each device gets a random id (localStorage). The server (D1) keeps one copy per id and a
// short sync code; typing the code on another device makes it use the same id.
// If the server has no database configured (503), everything stays local, as before.
import { useSyncExternalStore } from 'react';
import type { MeResponse, Prefs } from '../../shared/prefs';
import { formatSyncCode } from '../../shared/prefs';
import { getFavorites, setFavoritesFromSync } from './favorites';
import { PREFS_CHANGED, prefsUpdatedAt, setPrefsUpdatedAt } from './prefsClock';
import { getThemePref, setThemePref } from './theme';

const ID_KEY = 'user-id';
const CODE_KEY = 'sync-code';

export interface AccountState {
  available: boolean | null; // null = not checked yet
  code: string | null; // "K7PQ-3XMA"
}

let state: AccountState = { available: null, code: localStorage.getItem(CODE_KEY) };
const listeners = new Set<() => void>();
const set = (s: Partial<AccountState>) => {
  state = { ...state, ...s };
  if (s.code) localStorage.setItem(CODE_KEY, s.code);
  listeners.forEach((l) => l());
};

export function userId(): string {
  let id = localStorage.getItem(ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(ID_KEY, id);
  }
  return id;
}

const local = (): Prefs => ({ favorites: getFavorites(), theme: getThemePref(), updatedAt: prefsUpdatedAt() });

function apply(p: Prefs) {
  setFavoritesFromSync(p.favorites);
  setThemePref(p.theme, true);
  setPrefsUpdatedAt(p.updatedAt);
}

async function api(method: string, url: string, body?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: { 'x-user-id': userId(), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function take(r: MeResponse) {
  set({ available: true, code: formatSyncCode(r.syncCode) });
}

async function push() {
  if (state.available === false) return;
  try {
    const r = await api('PUT', '/api/me', local());
    if (r.ok) take((await r.json()) as MeResponse);
  } catch {
    /* offline: the next change or the next open retries */
  }
}

/** On open and when the app comes back: newer copy wins (server or this device). */
export async function syncNow() {
  try {
    const r = await api('GET', '/api/me');
    if (r.status === 503) return set({ available: false });
    if (!r.ok) return;
    const me = (await r.json()) as MeResponse;
    take(me);
    const mine = local();
    if (me.prefs && me.prefs.updatedAt > mine.updatedAt) apply(me.prefs);
    else if (mine.updatedAt > (me.prefs?.updatedAt ?? 0)) await push();
  } catch {
    /* offline */
  }
}

/** Use the preferences of the device that shows `code`. Returns an error message, or null. */
export async function joinWithCode(code: string): Promise<string | null> {
  try {
    const r = await api('POST', '/api/sync', { code });
    const body = (await r.json()) as MeResponse & { error?: string };
    if (!r.ok) return body.error ?? 'הסנכרון נכשל';
    localStorage.setItem(ID_KEY, body.userId);
    take(body);
    if (body.prefs) apply(body.prefs);
    else await push(); // the other device saved nothing yet: give it ours
    return null;
  } catch {
    return 'אין חיבור. נסו שוב.';
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
export function startSync() {
  window.addEventListener(PREFS_CHANGED, () => {
    clearTimeout(timer);
    timer = setTimeout(push, 800);
  });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  void syncNow();
}

export const useAccount = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

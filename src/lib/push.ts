// Push notifications on this device: permission, browser subscription, options.
// The server keeps the subscription (D1); the notifier Worker sends (see README "התראות").
import { useSyncExternalStore } from 'react';
import type { PushInfo, PushOpts } from '../../shared/push';
import { DEFAULT_PUSH_OPTS, sanitizePushOpts } from '../../shared/push';
import { userId } from './account';
import { isInstalled, isIos } from './install';

const OPTS_KEY = 'push-opts';

/** Why notifications can't be offered here, or 'ok'. */
export type PushSupport = 'ok' | 'ios-install' | 'unsupported';
export function pushSupport(): PushSupport {
  if (isIos() && !isInstalled()) return 'ios-install'; // iPhone: only from the home-screen app (iOS 16.4+)
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  return 'ok';
}

export interface PushState {
  on: boolean;
  permission: NotificationPermission | 'unknown';
  opts: PushOpts;
}

let state: PushState = {
  on: false,
  permission: 'Notification' in window ? Notification.permission : 'unknown',
  opts: sanitizePushOpts(JSON.parse(localStorage.getItem(OPTS_KEY) || 'null')),
};
const listeners = new Set<() => void>();
const set = (s: Partial<PushState>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
export const usePush = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

const call = (method: string, url: string, body?: unknown) =>
  fetch(url, { method, headers: { 'x-user-id': userId(), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

async function save(sub: PushSubscription, opts: PushOpts): Promise<boolean> {
  const r = await call('POST', '/api/push', { subscription: sub.toJSON(), opts });
  return r.ok;
}

export const getPushInfo = async (): Promise<PushInfo | null> => {
  try {
    const r = await fetch('/api/push');
    return r.ok ? ((await r.json()) as PushInfo) : null;
  } catch {
    return null;
  }
};

const keyBytes = (b64u: string) => Uint8Array.from(atob(b64u.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Ask permission (must follow a tap), subscribe, save on the server. */
export async function enablePush(): Promise<'on' | 'denied' | 'error'> {
  try {
    const perm = await Notification.requestPermission();
    set({ permission: perm });
    if (perm !== 'granted') return 'denied';
    const reg = await registration();
    const info = await getPushInfo();
    if (!reg || !info) return 'error';
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(info.publicKey) }));
    if (!(await save(sub, state.opts))) return 'error';
    set({ on: true });
    return 'on';
  } catch {
    return 'error';
  }
}

export async function disablePush(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) {
    await call('DELETE', '/api/push', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  }
  set({ on: false });
}

export async function setPushOpts(opts: PushOpts): Promise<void> {
  localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
  set({ opts });
  const sub = await (await registration())?.pushManager.getSubscription();
  if (sub) await save(sub, opts).catch(() => {});
}

export async function sendTestPush(): Promise<'ok' | 'error' | 'too-soon'> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return 'error';
  const r = await call('POST', '/api/push/test', { endpoint: sub.endpoint }).catch(() => null);
  return r?.ok ? 'ok' : r?.status === 429 ? 'too-soon' : 'error';
}

/** On open: is this device subscribed? Re-save it (the browser may have rotated it, or the sync code changed). */
export async function refreshPush(): Promise<void> {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  const sub = await (await registration())?.pushManager.getSubscription();
  set({ on: !!sub, permission: Notification.permission });
  if (sub) await save(sub, state.opts).catch(() => {});
}

export { DEFAULT_PUSH_OPTS };

/** This device's id as the notifier knows it (start of the endpoint's SHA-256), to name it in its settings. */
export async function deviceId(): Promise<string | null> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return null;
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sub.endpoint)));
  return [...d.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

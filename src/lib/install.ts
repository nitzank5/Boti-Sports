// "Add to home screen": who should be invited, and Android's one-tap install prompt.
// On iPhone notifications only work from the home-screen app, so this is the way in.
import { useSyncExternalStore } from 'react';

const VISITS = 'visits';
const DISMISSED = 'install-dismissed-at';
const PUSH_INVITE = 'push-invite-dismissed';
const AGAIN_AFTER_MS = 14 * 86400_000;

export const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Count visits once per browser session (call at startup). */
export function countVisit() {
  if (sessionStorage.getItem(VISITS)) return;
  sessionStorage.setItem(VISITS, '1');
  localStorage.setItem(VISITS, String(Number(localStorage.getItem(VISITS) || 0) + 1));
}

// Android (Chrome): the browser offers an install prompt we can show from a button.
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferred = e as InstallPrompt;
  emit();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  emit();
});
const useDeferred = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => deferred);

export async function promptInstall() {
  if (!deferred) return;
  await deferred.prompt();
  await deferred.userChoice;
  deferred = null;
  emit();
}

/** What to invite to now: install (iPhone guide / Android button), nothing, or (installed) turning on notifications. */
export function useInstallInvite(pushOn: boolean, now = Date.now()): 'ios' | 'android' | 'push' | null {
  const prompt = useDeferred();
  const dismissed = Number(localStorage.getItem(DISMISSED) || 0);
  if (isInstalled()) return !pushOn && !localStorage.getItem(PUSH_INVITE) ? 'push' : null;
  if (Number(localStorage.getItem(VISITS) || 0) < 2 || now - dismissed < AGAIN_AFTER_MS) return null;
  if (isIos()) return 'ios';
  return prompt ? 'android' : null;
}

export const dismissInstall = () => localStorage.setItem(DISMISSED, String(Date.now()));
export const dismissPushInvite = () => localStorage.setItem(PUSH_INVITE, '1');

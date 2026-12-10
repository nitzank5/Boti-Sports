// User preferences saved on the server (D1) so they follow the user between devices.
// The browser keeps its own copy (works offline and without the database).
import { TEAMS } from './teams';

export type ThemePref = 'auto' | 'light' | 'dark';
export interface Prefs {
  favorites: number[]; // ONE team ids
  theme: ThemePref;
  updatedAt: number; // ms; the newer copy wins when two devices disagree
}

export interface MeResponse {
  userId: string;
  syncCode: string; // "K7PQ-3XMA": typed on another device to share these preferences
  prefs: Prefs | null; // null = nothing saved yet
}

const KNOWN = new Set(TEAMS.map((t) => t.id));
const THEMES: ThemePref[] = ['auto', 'light', 'dark'];

/** Keep only valid values; anything else becomes a safe default. */
export function sanitizePrefs(v: unknown): Prefs {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const favorites = Array.isArray(o.favorites)
    ? [...new Set(o.favorites.filter((x): x is number => typeof x === 'number' && KNOWN.has(x)))].slice(0, 60)
    : [];
  const theme = THEMES.includes(o.theme as ThemePref) ? (o.theme as ThemePref) : 'auto';
  const updatedAt = typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? Math.min(o.updatedAt, Date.now() + 60_000) : 0;
  return { favorites, theme, updatedAt };
}

export const isUserId = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);

// No 0/O, 1/I/L: easy to read aloud and type. 31^8 ≈ 850 billion codes.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const normalizeSyncCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const formatSyncCode = (s: string) => `${s.slice(0, 4)}-${s.slice(4)}`;
export function newSyncCode(random: (n: number) => Uint8Array): string {
  return [...random(8)].map((b) => ALPHABET[b % ALPHABET.length]).join('');
}
export const isSyncCode = (s: string) => new RegExp(`^[${ALPHABET}]{8}$`).test(s);

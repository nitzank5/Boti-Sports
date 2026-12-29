// Push notifications: what each device asked for. Saved per device (one browser subscription).

export const REMIND_CHOICES = [0, 15, 30, 45, 60] as const; // minutes before kickoff; 0 = off

/** The kinds of notification, as they can be switched off per team. */
export type PushKind = 'remind' | 'lineup' | 'goals' | 'reds' | 'final' | 'news' | 'highlights';
export const PUSH_KINDS: PushKind[] = ['remind', 'lineup', 'goals', 'reds', 'final', 'news', 'highlights'];

export interface PushOpts {
  remind: number; // one of REMIND_CHOICES
  lineup: boolean; // lineups are out
  goals: boolean;
  reds: boolean;
  final: boolean; // final whistle
  news: boolean; // articles about my teams
  highlights: boolean; // the match highlights video is up
  digest: boolean; // morning summary: my teams' matches today
  /** Per team (ONE id): kinds switched off for that team only. Missing = everything on. */
  muted: Record<string, PushKind[]>;
}

export const DEFAULT_PUSH_OPTS: PushOpts = { remind: 45, lineup: true, goals: true, reds: true, final: true, news: true, highlights: true, digest: true, muted: {} };

export function sanitizePushOpts(v: unknown): PushOpts {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const bool = (k: keyof PushOpts) => (typeof o[k] === 'boolean' ? (o[k] as boolean) : (DEFAULT_PUSH_OPTS[k] as boolean));
  return {
    remind: (REMIND_CHOICES as readonly number[]).includes(o.remind as number) ? (o.remind as number) : DEFAULT_PUSH_OPTS.remind,
    lineup: bool('lineup'),
    goals: bool('goals'),
    reds: bool('reds'),
    final: bool('final'),
    news: bool('news'),
    highlights: bool('highlights'),
    digest: bool('digest'),
    muted: sanitizeMuted(o.muted),
  };
}

function sanitizeMuted(v: unknown): Record<string, PushKind[]> {
  const out: Record<string, PushKind[]> = {};
  if (!v || typeof v !== 'object') return out;
  for (const [team, kinds] of Object.entries(v as Record<string, unknown>).slice(0, 60)) {
    if (!/^\d{1,9}$/.test(team) || !Array.isArray(kinds)) continue;
    const ok = PUSH_KINDS.filter((k) => kinds.includes(k));
    if (ok.length > 0) out[team] = ok;
  }
  return out;
}

/** Does this device want this kind of notification about this team? */
export function wantsKind(opts: PushOpts, teamId: number, kind: PushKind): boolean {
  const on = kind === 'remind' ? opts.remind > 0 : opts[kind];
  return on && !opts.muted[String(teamId)]?.includes(kind);
}

/** A browser PushSubscription as JSON (subscription.toJSON()). */
export interface PushSubscriptionJson {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export function isSubscription(v: unknown): v is PushSubscriptionJson {
  const s = v as PushSubscriptionJson;
  return (
    !!s &&
    typeof s.endpoint === 'string' &&
    /^https:\/\/[^/\s]+\//.test(s.endpoint) &&
    s.endpoint.length < 1000 &&
    typeof s.keys?.p256dh === 'string' &&
    typeof s.keys?.auth === 'string' &&
    /^[A-Za-z0-9_-]{80,100}$/.test(s.keys.p256dh) &&
    /^[A-Za-z0-9_-]{16,30}$/.test(s.keys.auth)
  );
}

/** News notifications: at most this many a day per device, and none at night (Jerusalem time). */
export const NEWS_PER_DAY = 6;
export const NEWS_QUIET = { from: 23, to: 7 } as const;

/** Morning summary: sent once a day from this time (Jerusalem), until DIGEST_UNTIL_HOUR. */
export const DIGEST_AT = { hour: 8, minute: 30 } as const;
export const DIGEST_UNTIL_HOUR = 11;

/** What a notification carries to the service worker. */
export interface PushMessage {
  title: string;
  body: string;
  tag?: string; // same tag replaces the previous notification (e.g. the score of one match)
  url?: string; // opened on tap
}

/** GET /api/push */
export interface PushInfo {
  publicKey: string; // VAPID public key (base64url), for pushManager.subscribe
  notifierLastRun: number | null; // ms; when the scheduled sender last ran (null = never)
}

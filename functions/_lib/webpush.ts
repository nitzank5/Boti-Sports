// Web Push without libraries: payload encryption (RFC 8291, aes128gcm) and VAPID (RFC 8292),
// with WebCrypto only, so the same code runs in Pages Functions, the notifier Worker and Node tests.
//
// The VAPID key pair is made on first use and kept in D1 (table push_keys), so no secret has
// to be set by hand. Whoever can read the database could send notifications to subscribers of
// this site, which is no more than what database access already allows.
import type { PushMessage, PushOpts } from '../../shared/push';

const enc = new TextEncoder();

export function b64u(bytes: Uint8Array | ArrayBuffer): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function unb64u(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
};

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** RFC 8291 body: salt | record size | key id length | sender public key | ciphertext. */
export async function encryptPayload(plain: Uint8Array, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const sender = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const senderPublic = new Uint8Array((await crypto.subtle.exportKey('raw', sender.publicKey)) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    // Standard field name; the Workers types spell it $public.
    { name: 'ECDH', public: uaKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
    sender.privateKey,
    256,
  ));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, senderPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // One record: the data, then the 0x02 "last record" delimiter (no padding).
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plain, new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = senderPublic.length;
  return concat(header, senderPublic, cipher);
}

export interface VapidKeys {
  publicKey: string; // raw uncompressed point, base64url (the browser's applicationServerKey)
  privateJwk: JsonWebKey;
}

export async function newVapidKeys(): Promise<VapidKeys> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    publicKey: b64u((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer),
    privateJwk: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey,
  };
}

/** "vapid t=<JWT>, k=<public key>" for one push service (the JWT audience is its origin). */
export async function vapidAuth(endpoint: string, keys: VapidKeys, subject: string, now = Date.now()): Promise<string> {
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  // WebCrypto gives r|s (64 bytes), which is what ES256 wants.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`));
  return `vapid t=${header}.${claims}.${b64u(sig)}, k=${keys.publicKey}`;
}

export interface Subscriber {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** 'ok', 'gone' (subscription expired or removed: delete it) or 'error'. */
export type SendResult = 'ok' | 'gone' | 'error';

export async function sendPush(sub: Subscriber, msg: PushMessage, keys: VapidKeys, subject: string, ttlSeconds = 3600): Promise<SendResult> {
  try {
    const body = await encryptPayload(enc.encode(JSON.stringify(msg)), sub.p256dh, sub.auth);
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuth(sub.endpoint, keys, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttlSeconds),
        Urgency: 'high',
      },
      body,
    });
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.ok ? 'ok' : 'error';
  } catch {
    return 'error';
  }
}

// ---- Storage (D1) ----------------------------------------------------------

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY, public_key TEXT NOT NULL, private_jwk TEXT NOT NULL, created_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, opts TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_sent (key TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_state (match_id INTEGER PRIMARY KEY, state TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_news (rid TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS push_news_rid ON push_news (rid, at)',
].join('\n');

let schemaReady: Promise<unknown> | null = null;
export async function pushSchema(db: D1Database): Promise<void> {
  schemaReady ??= db.exec(SCHEMA).catch((e) => {
    schemaReady = null;
    throw e;
  });
  await schemaReady;
}

/** The site's VAPID keys, made on first use. */
export async function vapidKeys(db: D1Database): Promise<VapidKeys> {
  await pushSchema(db);
  const read = () => db.prepare('SELECT public_key, private_jwk FROM push_keys WHERE id = 1').first<{ public_key: string; private_jwk: string }>();
  let row = await read();
  if (!row) {
    const k = await newVapidKeys();
    // Two first requests at once: one insert wins, both then read the same keys.
    await db.prepare('INSERT OR IGNORE INTO push_keys (id, public_key, private_jwk, created_at) VALUES (1, ?, ?, ?)').bind(k.publicKey, JSON.stringify(k.privateJwk), Date.now()).run();
    row = await read();
  }
  if (!row) throw new Error('no VAPID keys');
  return { publicKey: row.public_key, privateJwk: JSON.parse(row.private_jwk) };
}

export interface SubRow {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  opts: string;
  created_at: number;
  prefs: string | null; // users.prefs (favorites), joined
}

export interface Subscription extends Subscriber {
  userId: string;
  opts: PushOpts;
  favorites: number[];
}

export const removeSub = (db: D1Database, endpoint: string) => db.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(endpoint).run();

/** Who to contact. VAPID "sub" claim: a contact URL for the push services (Apple requires one). */
export const VAPID_SUBJECT = 'https://boti-sports.pages.dev';

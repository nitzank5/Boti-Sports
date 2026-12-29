import { describe, expect, it } from 'vitest';
// Independent implementation (Mozilla's), used only here to check our encryption.
// @ts-expect-error no types
import * as eceNs from 'http_ece';
const ece = (eceNs as any).default ?? eceNs;
import { createECDH, createPublicKey, verify } from 'node:crypto';
import { b64u, encryptPayload, newVapidKeys, unb64u, vapidAuth } from '../functions/_lib/webpush';
import { isSubscription, sanitizePushOpts } from '../shared/push';

describe('web push', () => {
  it('encrypts so that a standard aes128gcm decoder reads it back', async () => {
    // The "browser" side: its key pair and auth secret.
    const ua = createECDH('prime256v1');
    ua.generateKeys();
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const msg = JSON.stringify({ title: '⚽ גול!', body: 'מכבי ת"א 1-2 הפועל ב"ש' });
    const body = await encryptPayload(new TextEncoder().encode(msg), b64u(ua.getPublicKey()), b64u(auth));
    const plain = ece.decrypt(Buffer.from(body), { version: 'aes128gcm', privateKey: ua, authSecret: Buffer.from(auth) });
    expect(plain.toString('utf8')).toBe(msg);
  });

  it('signs a VAPID token that verifies with the public key', async () => {
    const keys = await newVapidKeys();
    const header = await vapidAuth('https://web.push.apple.com/abc', keys, 'https://boti-sports.pages.dev', 1_700_000_000_000);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header)!;
    expect(m[4]).toBe(keys.publicKey);
    const claims = JSON.parse(new TextDecoder().decode(unb64u(m[2])));
    expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: 1_700_000_000 + 12 * 3600, sub: 'https://boti-sports.pages.dev' });
    const raw = unb64u(keys.publicKey);
    const pub = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33)) }, format: 'jwk' });
    const ok = verify('sha256', Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(unb64u(m[3])));
    expect(ok).toBe(true);
  });

  it('keeps only valid options and subscriptions', () => {
    expect(sanitizePushOpts({ remind: 7, goals: false, x: 1 })).toEqual({ remind: 45, lineup: true, goals: false, reds: true, final: true, news: true, highlights: true, digest: true, muted: {} });
    expect(sanitizePushOpts(null).remind).toBe(45);
    expect(sanitizePushOpts({ muted: { '3': ['goals', 'bogus'], x: ['news'], '5': [] } }).muted).toEqual({ '3': ['goals'] });
    const good = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } };
    expect(isSubscription(good)).toBe(true);
    expect(isSubscription({ ...good, endpoint: 'http://x/y' })).toBe(false);
    expect(isSubscription({ endpoint: good.endpoint })).toBe(false);
  });
});

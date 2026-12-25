import { generateKeyPairSync } from 'node:crypto';
import { SignJWT, importPKCS8 } from 'jose';
import { afterEach, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { buildServiceTokenVerifier } from '../src/middlewares/serviceAuth.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const production = { NODE_ENV: 'production', NOTIFICATION_DATABASE_URL: 'postgresql://live:example@db/cinema_notification' };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it.each(['', '   ', 'REPLACE_WITH_ED25519_PUBLIC_KEY', 'invalid pem', undefined])('fails startup for a missing or invalid production key %s', (pem) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(() => loadEnv({ ...production, SERVICE_TOKEN_PUBLIC_KEY_PEM: pem })).toThrow(/Environment validation/);
});
it('rejects a public key of a different type', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).publicKey.export({ type: 'spki', format: 'pem' });
  expect(() => loadEnv({ ...production, SERVICE_TOKEN_PUBLIC_KEY_PEM: other })).toThrow();
});
it.each([publicPem, publicPem.replaceAll('\n', '\\n')])('accepts a configured Ed25519 public key', (pem) => {
  expect(loadEnv({ ...production, SERVICE_TOKEN_PUBLIC_KEY_PEM: pem }).NODE_ENV).toBe('production');
});
it.each([
  [60, 120, true], [61, 120, false], [-1, 120, false],
  [undefined, 120, false], [0, undefined, false], [0, -1, false],
])('validates age %s and expiry %s independently', async (age, expiresIn, valid) => {
  const now = 1800000000;
  vi.useFakeTimers();
  vi.setSystemTime(now * 1000);
  const payload = { iss: 'cinema-core-api', aud: 'notification-service', sub: 'core-api', scope: 'mail:send' };
  if (age !== undefined) payload.iat = now - age;
  if (expiresIn !== undefined) payload.exp = now + expiresIn;
  const key = await importPKCS8(privatePem, 'EdDSA');
  const token = await new SignJWT(payload).setProtectedHeader({ alg: 'EdDSA' }).sign(key);
  const req = { headers: { authorization: 'Bearer ' + token } };
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const next = vi.fn();
  await buildServiceTokenVerifier({ getPublicKeyPem: () => publicPem })(req, res, next);
  if (valid) {
    expect(next).toHaveBeenCalledOnce();
    expect(req.serviceCaller).toEqual({ sub: 'core-api', scopes: ['mail:send'] });
  } else {
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  }
});

import { beforeAll, describe, expect, it, vi } from 'vitest';
import { generateKeyPair, exportSPKI, SignJWT } from 'jose';
import { buildServiceTokenVerifier } from '../src/middlewares/serviceAuth.js';

describe('Notification service token verifier unit', () => {
  let privateKey;
  let pem;
  beforeAll(async () => {
    const keys = await generateKeyPair('EdDSA');
    privateKey = keys.privateKey;
    pem = await exportSPKI(keys.publicKey);
  });
  async function token(overrides = {}, key = privateKey, alg = 'EdDSA') {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({ iss: 'cinema-core-api', aud: 'notification-service', sub: 'core-api', scope: 'mail:send', iat: now, exp: now + 60, ...overrides })
      .setProtectedHeader({ alg }).sign(key);
  }
  async function verify(authorization, publicPem = pem) {
    const req = { headers: { authorization } };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn();
    await buildServiceTokenVerifier({ getPublicKeyPem: () => publicPem })(req, res, next);
    return { req, res, next };
  }
  async function rejected(header, status, code, publicPem = pem) {
    const { req, res, next } = await verify(header, publicPem);
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ error: expect.objectContaining({ code }) }));
    expect(next).not.toHaveBeenCalled();
    expect(req.serviceCaller).toBeUndefined();
  }
  it.each([undefined, 'Basic abc', 'Bearer '])('rejects a missing bearer token %s', async (header) => {
    await rejected(header, 401, header === 'Bearer ' ? 'INVALID_SERVICE_TOKEN' : 'UNAUTHORIZED');
  });
  it.each(['', 'REPLACE_WITH_ED25519_PUBLIC_KEY'])('reports missing key configuration %s', async (key) => {
    await rejected('Bearer token', 503, 'SERVICE_KEY_NOT_CONFIGURED', key);
  });
  it('rejects malformed PEM', async () => rejected('Bearer token', 401, 'INVALID_SERVICE_TOKEN', 'invalid pem'));
  it('rejects a different public key', async () => {
    const other = await generateKeyPair('EdDSA');
    await rejected('Bearer ' + await token(), 401, 'INVALID_SERVICE_TOKEN', await exportSPKI(other.publicKey));
  });
  it.each([{ exp: 1 }, { iss: 'other' }, { aud: 'other' }])('rejects invalid registered claims %j', async (claims) => {
    await rejected('Bearer ' + await token(claims), 401, 'INVALID_SERVICE_TOKEN');
  });
  it('rejects an HS256 token', async () => {
    await rejected('Bearer ' + await token({}, new Uint8Array(32).fill(7), 'HS256'), 401, 'INVALID_SERVICE_TOKEN');
  });
  it.each([undefined, 'mail:read'])('requires the mail:send scope %s', async (scope) => {
    await rejected('Bearer ' + await token({ scope }), 403, 'INSUFFICIENT_SCOPE');
  });
  it('attaches the caller for a valid token', async () => {
    const { req, res, next } = await verify('Bearer ' + await token());
    expect(req.serviceCaller).toEqual({ sub: 'core-api', scopes: ['mail:send'] });
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
  it('accepts whitespace-separated scopes and escaped PEM newlines', async () => {
    const { req, next } = await verify('Bearer ' + await token({ scope: 'mail:read  mail:send\tother' }), pem.replaceAll('\n', '\\n'));
    expect(req.serviceCaller.scopes).toEqual(['mail:read', 'mail:send', 'other']);
    expect(next).toHaveBeenCalledOnce();
  });
});

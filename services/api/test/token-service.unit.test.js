import { generateKeyPairSync } from 'node:crypto';
import { decodeProtectedHeader, jwtVerify } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { env } from '../src/config/env.js';
import {
  generateHexToken,
  generateOpaqueToken,
  hashToken,
  signAccessToken,
  signNotificationServiceToken,
} from '../src/services/token.service.js';

describe('Core API token.service unit tests', () => {
  let privatePem;
  let publicKey;
  let otherPublicKey;

  beforeAll(() => {
    const pair = generateKeyPairSync('ed25519');
    privatePem = pair.privateKey.export({ type: 'pkcs8', format: 'pem' });
    publicKey = pair.publicKey;
    otherPublicKey = generateKeyPairSync('ed25519').publicKey;
  });

  it.each(['', '   ', null])(
    'returns null when SERVICE_TOKEN_PRIVATE_KEY_PEM is missing (%j)',
    async (pem) => {
      await expect(signNotificationServiceToken({ privateKeyPem: pem })).resolves.toBeNull();
    },
  );

  it('returns null when privateKeyPem is omitted and env.SERVICE_TOKEN_PRIVATE_KEY_PEM is empty', async () => {
    const previous = env.SERVICE_TOKEN_PRIVATE_KEY_PEM;
    env.SERVICE_TOKEN_PRIVATE_KEY_PEM = '';
    try {
      await expect(signNotificationServiceToken()).resolves.toBeNull();
    } finally {
      env.SERVICE_TOKEN_PRIVATE_KEY_PEM = previous;
    }
  });

  it('returns null when private key PEM contains the placeholder marker', async () => {
    await expect(
      signNotificationServiceToken({
        privateKeyPem: '-----BEGIN PRIVATE KEY-----\nREPLACE_WITH_ED25519\n-----END PRIVATE KEY-----',
      }),
    ).resolves.toBeNull();
  });

  it('signs a valid EdDSA service JWT with expected header and claims (60s TTL)', async () => {
    const token = await signNotificationServiceToken({ privateKeyPem: privatePem });
    expect(typeof token).toBe('string');

    const header = decodeProtectedHeader(token);
    expect(header).toEqual({ alg: 'EdDSA', typ: 'JWT' });

    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ['EdDSA'],
      issuer: 'cinema-core-api',
      audience: 'notification-service',
      maxTokenAge: '60s',
      requiredClaims: ['exp', 'iat'],
    });

    expect(payload.sub).toBe('cinema-core-api');
    expect(payload.scope).toBe('mail:send');
    expect(payload.exp - payload.iat).toBe(60);
  });

  it('normalizes escaped \\n newlines and surrounding whitespace in PEM', async () => {
    const escapedPem = `  ${privatePem.replaceAll('\n', '\\n')}  `;
    const token = await signNotificationServiceToken({ privateKeyPem: escapedPem });
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ['EdDSA'],
      issuer: 'cinema-core-api',
      audience: 'notification-service',
    });
    expect(payload.scope).toBe('mail:send');
  });

  it('supports custom scope claim and fails verification under a different Ed25519 key', async () => {
    const token = await signNotificationServiceToken({
      privateKeyPem: privatePem,
      scope: 'mail:send mail:audit',
    });
    const { payload } = await jwtVerify(token, publicKey, { algorithms: ['EdDSA'] });
    expect(payload.scope).toBe('mail:send mail:audit');

    await expect(jwtVerify(token, otherPublicKey, { algorithms: ['EdDSA'] })).rejects.toThrow();
  });

  it('throws when non-placeholder PEM is malformed', async () => {
    await expect(
      signNotificationServiceToken({ privateKeyPem: 'not-a-valid-pkcs8-pem' }),
    ).rejects.toThrow();
  });

  it('produces deterministic SHA-256 hex digests via hashToken', () => {
    const digestA = hashToken('secret-refresh-token');
    const digestB = hashToken('secret-refresh-token');
    const digestOther = hashToken('different-token');

    expect(digestA).toMatch(/^[a-f0-9]{64}$/);
    expect(digestA).toBe(digestB);
    expect(digestA).not.toBe(digestOther);
  });

  it('generates distinct cryptographic opaque and hex tokens of expected format', () => {
    const opaqueA = generateOpaqueToken(32);
    const opaqueB = generateOpaqueToken(32);
    expect(opaqueA).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(opaqueA).not.toBe(opaqueB);

    const hexA = generateHexToken(16);
    const hexB = generateHexToken(16);
    expect(hexA).toMatch(/^[a-f0-9]{32}$/);
    expect(hexA).not.toBe(hexB);
  });

  it('signs HS256 access tokens with sub, role, cinemaIds, tokenVersion and configured TTL', async () => {
    const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    const token = await signAccessToken({
      userId: 'user-123',
      role: 'manager',
      cinemaIds: ['cinema-1', 'cinema-2'],
      tokenVersion: 4,
    });

    expect(decodeProtectedHeader(token)).toEqual({ alg: 'HS256', typ: 'JWT' });

    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

    expect(payload.sub).toBe('user-123');
    expect(payload.role).toBe('manager');
    expect(payload.cinemaIds).toEqual(['cinema-1', 'cinema-2']);
    expect(payload.tokenVersion).toBe(4);
    expect(payload.exp - payload.iat).toBe(env.ACCESS_TOKEN_TTL_SECONDS);
  });
});

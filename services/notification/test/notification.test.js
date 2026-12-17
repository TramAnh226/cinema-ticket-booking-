import { generateKeyPairSync } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createNotificationApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { escapeHtml } from '../src/utils/emailHelpers.js';

describe('@cinema/notification Ed25519 service auth & escaping', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const app = createNotificationApp({ getPublicKeyPem: () => publicPem });

  it('GET /health returns 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('@cinema/notification');
  });

  it('accepts valid Ed25519 service token with 60s expiry and correct aud/scope', async () => {
    const key = await importPKCS8(privatePem, 'EdDSA');
    const token = await new SignJWT({ scope: 'mail:send' })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('cinema-core-api')
      .setAudience('notification-service')
      .setSubject('core-api')
      .setIssuedAt()
      .setExpirationTime('60s')
      .sign(key);

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ to: 'guest@example.com' });

    expect(res.status).toBe(202);
    expect(res.body.accepted).toBe(true);
  });

  it('rejects service token with wrong audience (401)', async () => {
    const key = await importPKCS8(privatePem, 'EdDSA');
    const token = await new SignJWT({ scope: 'mail:send' })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('cinema-core-api')
      .setAudience('wrong-service')
      .setSubject('core-api')
      .setExpirationTime('60s')
      .sign(key);

    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(401);
  });

  it('escapes HTML tags in email template values', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('requires real DB URL in production while preserving dev/test defaults', () => {
    expect(loadEnv({ NODE_ENV: 'development' }).NOTIFICATION_DATABASE_URL).toContain(
      'notification_dev_pass',
    );

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          NOTIFICATION_DATABASE_URL:
            'postgresql://notification_user:notification_dev_pass@localhost:5432/cinema_notification',
        }),
      ).toThrow(/Insecure production environment/);
    } finally {
      errSpy.mockRestore();
    }

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      NOTIFICATION_DATABASE_URL: 'postgresql://prod_notif:strong@db:5432/cinema_notification',
    });
    expect(prodEnv.NODE_ENV).toBe('production');
  });
});

import crypto, { generateKeyPairSync } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNotificationApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import {
  buildTransportOptions,
  renderEmailTemplate,
  sanitizeHttpUrl,
} from '../src/services/notification.service.js';
import { escapeHtml } from '../src/utils/emailHelpers.js';

function createInMemoryEmailLogModel() {
  const logs = [];
  return {
    logs,
    async createLog(data) {
      const row = { id: crypto.randomUUID(), ...data };
      logs.push(row);
      return row;
    },
    async updateLog(id, data) {
      const idx = logs.findIndex((item) => item.id === id);
      if (idx === -1) return null;
      logs[idx] = { ...logs[idx], ...data };
      return logs[idx];
    },
  };
}

describe('@cinema/notification Ed25519 service auth, mailer & escaping', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });

  let emailLogModel;
  let sentMails;
  let shouldFailMailer;
  let app;

  async function signToken({ audience = 'notification-service', scope = 'mail:send' } = {}) {
    const key = await importPKCS8(privatePem, 'EdDSA');
    return new SignJWT({ scope })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setIssuer('cinema-core-api')
      .setAudience(audience)
      .setSubject('core-api')
      .setIssuedAt()
      .setExpirationTime('60s')
      .sign(key);
  }

  beforeEach(() => {
    emailLogModel = createInMemoryEmailLogModel();
    sentMails = [];
    shouldFailMailer = false;
    const mailer = {
      async sendMail(mail) {
        if (shouldFailMailer) {
          throw new Error('SMTP connection refused');
        }
        sentMails.push(mail);
        return { messageId: 'mock-msg-id' };
      },
    };
    app = createNotificationApp({
      getPublicKeyPem: () => publicPem,
      emailLogModel,
      mailer,
    });
  });

  it('GET /health returns 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('@cinema/notification');
  });

  it('accepts valid Ed25519 token, sends escaped email, and logs sent status', async () => {
    const token = await signToken();
    const res = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({
        template: 'verify-email',
        to: 'guest@example.com',
        data: {
          fullName: '<script>alert(1)</script>',
          verifyUrl: 'http://localhost:5173/verify-email?token=abc',
        },
      });

    expect(res.status).toBe(202);
    expect(res.body.accepted).toBe(true);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sentMails[0].html).not.toContain('<script>alert(1)</script>');
    expect(emailLogModel.logs).toHaveLength(1);
    expect(emailLogModel.logs[0].status).toBe('sent');
  });

  it('rejects missing token (401), wrong audience (401), and wrong scope (403)', async () => {
    const noAuthRes = await request(app).post('/api/v1/notifications/send').send({});
    expect(noAuthRes.status).toBe(401);

    const wrongAudToken = await signToken({ audience: 'wrong-service' });
    const wrongAudRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${wrongAudToken}`)
      .send({});
    expect(wrongAudRes.status).toBe(401);

    const wrongScopeToken = await signToken({ scope: 'mail:read' });
    const wrongScopeRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${wrongScopeToken}`)
      .send({});
    expect(wrongScopeRes.status).toBe(403);
  });

  it('rejects invalid recipient or template with 422 and logs 502 when SMTP fails', async () => {
    const token = await signToken();
    const badRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ template: 'verify-email', to: 'not-an-email' });
    expect(badRes.status).toBe(422);
    expect(badRes.body.error.requestId).toBeTruthy();

    shouldFailMailer = true;
    const failRes = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .send({ template: 'verify-email', to: 'guest@example.com' });
    expect(failRes.status).toBe(502);
    expect(failRes.body.error.code).toBe('EMAIL_SEND_FAILED');
    expect(emailLogModel.logs[0].status).toBe('failed');
  });

  describe('Email escaping & template unit tests (>= 8 cases)', () => {
    it('escapes script tags', () => {
      expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    });

    it('escapes ampersands and quotes', () => {
      expect(escapeHtml(`A & "B" 'C'`)).toBe('A &amp; &quot;B&quot; &#39;C&#39;');
    });

    it('handles null and undefined safely', () => {
      expect(escapeHtml(null)).toBe('');
      expect(escapeHtml(undefined)).toBe('');
    });

    it('allows http and https URLs in sanitizeHttpUrl', () => {
      expect(sanitizeHttpUrl('https://cinevn.local/verify?t=1')).toBe(
        'https://cinevn.local/verify?t=1',
      );
      expect(sanitizeHttpUrl('http://localhost:5173/verify')).toBe('http://localhost:5173/verify');
    });

    it('blocks javascript: and invalid URLs in sanitizeHttpUrl', () => {
      expect(sanitizeHttpUrl('javascript:alert(1)')).toBe('#');
      expect(sanitizeHttpUrl('not a url')).toBe('#');
      expect(sanitizeHttpUrl('')).toBe('#');
    });

    it('renders verify-email template with escaped data and rejects unknown templates', () => {
      const rendered = renderEmailTemplate('verify-email', {
        fullName: '<b>Nguyên</b>',
        verifyUrl: 'https://cinevn.local/verify',
      });
      expect(rendered.subject).toContain('CineVN');
      expect(rendered.html).toContain('&lt;b&gt;Nguyên&lt;/b&gt;');
      expect(() => renderEmailTemplate('unknown-template', {})).toThrow();
    });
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

  it('supports optional SMTP_USER/SMTP_PASS auth and rejects half-configured credentials', () => {
    const localEnv = loadEnv({ NODE_ENV: 'development' });
    expect(localEnv.SMTP_USER).toBe('');
    expect(localEnv.SMTP_PASS).toBe('');
    expect(buildTransportOptions(localEnv)).not.toHaveProperty('auth');

    const cloudEnv = loadEnv({
      NODE_ENV: 'development',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_SECURE: 'false',
      SMTP_USER: 'apikey',
      SMTP_PASS: 'secret-pass',
    });
    expect(buildTransportOptions(cloudEnv)).toEqual({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'apikey', pass: 'secret-pass' },
    });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'development', SMTP_USER: 'only-user' })).toThrow();
      expect(() => loadEnv({ NODE_ENV: 'development', SMTP_PASS: 'only-pass' })).toThrow();
    } finally {
      errSpy.mockRestore();
    }
  });
});

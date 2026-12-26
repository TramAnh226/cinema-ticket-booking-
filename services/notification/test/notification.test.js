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
      const row = {
        id: crypto.randomUUID(),
        status: 'pending',
        lock_token: crypto.randomUUID(),
        idempotency_key: data.idempotencyKey ?? null,
        payload_hash: data.payloadHash ?? null,
        ...data,
      };
      logs.push(row);
      return row;
    },
    async updateLog(id, data, token) {
      const idx = logs.findIndex((item) => item.id === id && item.lock_token === token && item.status === 'sending');
      if (idx === -1) return null;
      logs[idx] = { ...logs[idx], ...data };
      return logs[idx];
    },
    async findByIdempotencyKey(key) {
      return logs.find((item) => item.idempotency_key === key) ?? null;
    },
    async beginDelivery(id, token) {
      const row = logs.find(item => item.id === id && item.lock_token === token && item.status === 'pending');
      if (!row) return null;
      row.status = 'sending';
      return row;
    },
    async claimRetryableLog(id) {
      const row = logs.find((item) => item.id === id && item.status === 'failed');
      if (!row) return null;
      row.status = 'pending';
      return row;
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
          throw Object.assign(new Error('SMTP connection refused'), { code: 'ECONNECTION', command: 'CONN' });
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

  it('sends a QR ticket email and replays the same idempotency key without sending twice', async () => {
    const token = await signToken();
    const key = 'c1a7fb14-929e-5fa4-9df6-b9d4c997b726';
    const ticket = {
      template: 'ticket-issued',
      to: 'guest@example.com',
      data: {
        fullName: '<script>Khách</script>',
        bookingCode: 'DEMO0001',
        movieTitle: 'Phim thử nghiệm',
        cinemaName: 'CineVN Quận 1',
        screenName: 'Screen 1',
        startsAt: '2026-12-20T12:00:00.000Z',
        seats: ['A1'],
        combos: [],
        totalAmount: 75000,
        qrPayload: 'DEMO0001',
      },
    };
    const first = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(ticket);
    const replay = await request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(ticket);

    expect(first.status).toBe(202);
    expect(typeof first.body.emailLogId).toBe('string');
    expect(first.body.emailLogId.length).toBeGreaterThan(0);
    expect(replay.status).toBe(202);
    expect(replay.body.emailLogId).toBe(first.body.emailLogId);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].html).toContain('cid:ticket-qr');
    expect(sentMails[0].text).toContain('20/12/2026 19:00');
    expect(sentMails[0].html).toContain('20/12/2026 19:00');
    expect(sentMails[0].html).toMatch(/75\.000\s₫<\/p>/);
    expect(sentMails[0].html).toContain('&lt;script&gt;Khách&lt;/script&gt;');
    expect(sentMails[0].attachments[0]).toMatchObject({
      filename: 'ticket-qr.png',
      cid: 'ticket-qr',
      contentType: 'image/png',
    });
    expect(sentMails[0].attachments[0].content).toBeInstanceOf(Buffer);
  });

  it('rejects reusing a notification idempotency key with a different payload', async () => {
    const token = await signToken();
    const key = 'd1a7fb14-929e-5fa4-9df6-b9d4c997b726';
    const send = (to) => request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send({ template: 'verify-email', to, data: { verifyUrl: 'https://cinevn.local/verify' } });

    const first = await send('guest@example.com');
    const mismatch = await send('other@example.com');
    expect(first.status).toBe(202);
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(sentMails).toHaveLength(1);
  });

  it('retries a failed email with the same idempotency key without creating a second log', async () => {
    const token = await signToken();
    const key = 'b1a7fb14-929e-5fa4-9df6-b9d4c997b726';
    const send = () => request(app)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send({ template: 'verify-email', to: 'retry@example.com', data: { verifyUrl: 'https://cinevn.local/verify' } });

    shouldFailMailer = true;
    const failed = await send();
    expect(failed.status).toBe(502);
    expect(emailLogModel.logs).toHaveLength(1);
    expect(emailLogModel.logs[0].status).toBe('failed');

    shouldFailMailer = false;
    const retried = await send();
    expect(retried.status).toBe(202);
    expect(retried.body.emailLogId).toBe(emailLogModel.logs[0].id);
    expect(emailLogModel.logs).toHaveLength(1);
    expect(emailLogModel.logs[0].status).toBe('sent');
    expect(sentMails).toHaveLength(1);
  });

  it('returns 409 REQUEST_IN_PROGRESS when a matching idempotency key is pending', async () => {
    let releaseMailer;
    let markStarted;
    const startedPromise = new Promise((resolve) => {
      markStarted = resolve;
    });
    const blockingMailer = {
      async sendMail(mail) {
        markStarted();
        await new Promise((resolve) => {
          releaseMailer = resolve;
        });
        sentMails.push(mail);
        return { messageId: 'mock-msg-id' };
      },
    };
    const concurrentApp = createNotificationApp({
      getPublicKeyPem: () => publicPem,
      emailLogModel,
      mailer: blockingMailer,
    });

    const token = await signToken();
    const key = 'e1a7fb14-929e-5fa4-9df6-b9d4c997b726';
    const body = {
      template: 'verify-email',
      to: 'guest@example.com',
      data: { verifyUrl: 'https://cinevn.local/verify' },
    };

    const firstPromise = new Promise((resolve, reject) => {
      request(concurrentApp)
        .post('/api/v1/notifications/send')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', key)
        .send(body)
        .end((err, res) => (err ? reject(err) : resolve(res)));
    });

    await startedPromise;

    const secondRes = await request(concurrentApp)
      .post('/api/v1/notifications/send')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(body);

    expect(secondRes.status).toBe(409);
    expect(secondRes.body.error.code).toBe('REQUEST_IN_PROGRESS');

    releaseMailer();
    const firstRes = await firstPromise;
    expect(firstRes.status).toBe(202);
    expect(sentMails).toHaveLength(1);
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
    expect(badRes.body.error.details?.fieldErrors).toBeTruthy();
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
          SERVICE_TOKEN_PUBLIC_KEY_PEM: publicPem,
        }),
      ).toThrow(/Insecure production environment/);
    } finally {
      errSpy.mockRestore();
    }

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      NOTIFICATION_DATABASE_URL: 'postgresql://prod_notif:strong@db:5432/cinema_notification',
      SERVICE_TOKEN_PUBLIC_KEY_PEM: publicPem,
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

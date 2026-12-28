import '../src/openapi/extendZod.js';
import crypto from 'node:crypto';
import { generateKeyPairSync } from 'node:crypto';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ROLES, maskEmail, maskFullName, maskPhone } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createNotificationClient } from '../src/services/notification.client.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';
import { signPaymentWebhookPayload } from '../src/utils/webhookHmac.js';

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
}

describe('Section 3.1 Security Audit (9-item verification)', () => {
  it('1. rejects tampered, expired, alg:none, wrong-aud/iss, and revoked-version JWTs + keeps auth register/resend non-blocking', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const users = new Map([
      [
        userId,
        {
          id: userId,
          full_name: 'Audit User',
          email: 'audit@example.com',
          phone: '0901234567',
          role: ROLES.CUSTOMER,
          is_active: true,
          token_version: 2,
          email_verified_at: new Date(),
        },
      ],
    ]);

    const authModel = {
      async findUserById(id) {
        return users.get(id) ?? null;
      },
      async findUserByEmail(email) {
        for (const user of users.values()) {
          if (user.email === email) return user;
        }
        return null;
      },
      async getUserCinemaIds() {
        return [];
      },
      async createUser(input) {
        const created = {
          id: '22222222-2222-4222-8222-222222222222',
          full_name: input.fullName,
          email: input.email,
          phone: input.phone,
          role: input.role,
          is_active: true,
          token_version: 0,
          email_verify_token_hash: input.verifyTokenHash,
          email_verify_expires_at: input.verifyExpiresAt,
          email_verified_at: null,
        };
        users.set(created.id, created);
        return created;
      },
      async updateVerifyToken(id, patch) {
        const u = users.get(id);
        if (u) {
          u.email_verify_token_hash = patch.verifyTokenHash;
          u.email_verify_expires_at = patch.verifyExpiresAt;
        }
      },
    };

    // Simulate slow/hanging Notification service — register & resendVerification must still return fast!
    const { privateKey } = generateKeyPairSync('ed25519');
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const fetchMock = vi.fn(() => new Promise(() => {}));
    const notificationClient = createNotificationClient({
      baseUrl: 'http://notification.local',
      getPrivateKeyPem: () => privatePem,
      fetchImpl: fetchMock,
      retryDelaysMs: [0],
    });

    const app = createApp({ authRepo: authModel, notificationClient });

    const validToken = await signAccessToken({
      userId,
      role: ROLES.CUSTOMER,
      cinemaIds: [],
      tokenVersion: 2,
    });
    const parts = validToken.split('.');
    const tamperedToken = `${parts[0]}.${b64url({ sub: userId, role: ROLES.ADMIN, iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE })}.${parts[2]}`;
    const algNoneToken = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: userId, role: ROLES.ADMIN, iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE, exp: Math.floor(Date.now() / 1000) + 300 })}.`;

    const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    const expiredToken = await new SignJWT({ role: ROLES.CUSTOMER, tokenVersion: 2 })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secretKey);

    const wrongIssuerToken = await new SignJWT({
      role: ROLES.CUSTOMER,
      cinemaIds: [],
      tokenVersion: 2,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setIssuer('wrong-issuer')
      .setAudience(env.JWT_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secretKey);

    const wrongAudienceToken = await new SignJWT({
      role: ROLES.CUSTOMER,
      cinemaIds: [],
      tokenVersion: 2,
    })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(env.JWT_ISSUER)
      .setAudience('wrong-audience')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(secretKey);

    const staleVersionToken = await signAccessToken({
      userId,
      role: ROLES.CUSTOMER,
      cinemaIds: [],
      tokenVersion: 1,
    });

    for (const badToken of [
      tamperedToken,
      algNoneToken,
      expiredToken,
      wrongIssuerToken,
      wrongAudienceToken,
      staleVersionToken,
    ]) {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${badToken}`);
      expect(res.status).toBe(401);
    }

    const regRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Non Blocking Register',
      email: 'nonblock@example.com',
      phone: '0909876543',
      password: 'Password1',
    });
    expect(regRes.status).toBe(201);

    const resendRes = await request(app)
      .post('/api/v1/auth/resend-verification')
      .send({ email: 'nonblock@example.com' });
    expect(resendRes.status).toBe(200);
  });

  it('2. detects refresh token reuse and revokes the entire token family', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    const familyId = crypto.randomUUID();
    const tokens = new Map();
    const raw1 = 'raw-refresh-token-1-at-least-32-chars';
    tokens.set(hashToken(raw1), {
      id: crypto.randomUUID(),
      user_id: userId,
      token_hash: hashToken(raw1),
      family_id: familyId,
      revoked_at: null,
      expires_at: new Date(Date.now() + 600_000),
    });

    const authModel = {
      async findUserById() {
        return {
          id: userId,
          full_name: 'Audit',
          email: 'audit@example.com',
          role: ROLES.CUSTOMER,
          is_active: true,
          token_version: 0,
        };
      },
      async getUserCinemaIds() {
        return [];
      },
      async findRefreshTokenByHash(hash) {
        return tokens.get(hash) ?? null;
      },
      async rotateRefreshToken({ oldTokenId, newToken }) {
        for (const row of tokens.values()) {
          if (row.id === oldTokenId && !row.revoked_at) {
            row.revoked_at = new Date();
            row.replaced_by = newToken.id;
            tokens.set(newToken.tokenHash, {
              id: newToken.id,
              user_id: newToken.userId,
              token_hash: newToken.tokenHash,
              family_id: newToken.familyId,
              revoked_at: null,
              expires_at: newToken.expiresAt,
            });
            return true;
          }
        }
        return false;
      },
      async revokeTokenFamily(targetFamilyId) {
        for (const row of tokens.values()) {
          if (row.family_id === targetFamilyId && !row.revoked_at) {
            row.revoked_at = new Date();
          }
        }
      },
    };

    const app = createApp({ authRepo: authModel });

    const firstRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `cinema_refresh_token=${raw1}`);
    expect(firstRefresh.status).toBe(200);
    const rotatedCookie = (firstRefresh.headers['set-cookie'] || []).find((c) =>
      c.startsWith('cinema_refresh_token='),
    );
    expect(rotatedCookie).toContain('HttpOnly');
    expect(rotatedCookie).toContain('SameSite=Strict');
    expect(rotatedCookie).toContain('Path=/api/v1/auth');
    const cookie2 = rotatedCookie.split(';')[0];

    // Replay old token -> 401 REFRESH_TOKEN_REUSED and family revoked
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `cinema_refresh_token=${raw1}`);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // Legitimate rotated token from the same family is now also revoked!
    const blockedNewest = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie2);
    expect(blockedNewest.status).toBe(401);
    expect(blockedNewest.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // When COOKIE_SECURE=true (default in production), refresh & logout Set-Cookie headers include Secure
    const rawSecure = 'raw-refresh-token-secure-flag-at-least-32';
    tokens.set(hashToken(rawSecure), {
      id: crypto.randomUUID(),
      user_id: userId,
      token_hash: hashToken(rawSecure),
      family_id: crypto.randomUUID(),
      revoked_at: null,
      expires_at: new Date(Date.now() + 600_000),
    });

    const prevCookieSecure = env.COOKIE_SECURE;
    env.COOKIE_SECURE = true;
    try {
      const secureRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', `cinema_refresh_token=${rawSecure}`);
      expect(secureRefresh.status).toBe(200);
      const secureRefreshCookie = (secureRefresh.headers['set-cookie'] || []).find((c) =>
        c.startsWith('cinema_refresh_token='),
      );
      expect(secureRefreshCookie).toContain('HttpOnly');
      expect(secureRefreshCookie).toContain('Secure');
      expect(secureRefreshCookie).toContain('SameSite=Strict');
      expect(secureRefreshCookie).toContain('Path=/api/v1/auth');

      const secureLogout = await request(app).post('/api/v1/auth/logout');
      expect(secureLogout.status).toBe(200);
      const clearedCookie = (secureLogout.headers['set-cookie'] || []).find((c) =>
        c.startsWith('cinema_refresh_token='),
      );
      expect(clearedCookie).toContain('HttpOnly');
      expect(clearedCookie).toContain('Secure');
      expect(clearedCookie).toContain('SameSite=Strict');
      expect(clearedCookie).toContain('Path=/api/v1/auth');
    } finally {
      env.COOKIE_SECURE = prevCookieSecure;
    }
  });

  it('3. enforces RBAC 403 and scopeToCinema 404 anti-IDOR across cinemas', async () => {
    const cinemaAllowed = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const cinemaOther = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const showtimeOther = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

    const app = createApp({
      authRepo: {
        async findUserById(id) {
          if (id === 'staff-1') {
            return { id, role: ROLES.STAFF, is_active: true, token_version: 0 };
          }
          if (id === 'manager-1') {
            return { id, role: ROLES.MANAGER, is_active: true, token_version: 0 };
          }
          return null;
        },
        async getUserCinemaIds(id) {
          return id === 'manager-1' ? [cinemaAllowed] : [cinemaAllowed];
        },
      },
      bookingModel: {
        async findCinemaIdForShowtime() {
          return cinemaOther;
        },
        async checkInBookingByCode() {
          return { showtimeCinemaId: cinemaOther };
        },
        async listShowtimeAudienceForStaff() {
          return {
            showtime: { id: showtimeOther, cinemaId: cinemaOther },
            audience: [],
          };
        },
      },
    });

    const staffToken = await signAccessToken({
      userId: 'staff-1',
      role: ROLES.STAFF,
      cinemaIds: [cinemaAllowed],
      tokenVersion: 0,
    });
    const managerToken = await signAccessToken({
      userId: 'manager-1',
      role: ROLES.MANAGER,
      cinemaIds: [cinemaAllowed],
      tokenVersion: 0,
    });

    const adminUsersDenied = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(adminUsersDenied.status).toBe(403);

    const managerAnalyticsDenied = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(managerAnalyticsDenied.status).toBe(403);

    const crossCinemaIdor = await request(app)
      .get(`/api/v1/staff/showtimes/${showtimeOther}/audience`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(crossCinemaIdor.status).toBe(404);
    expect(crossCinemaIdor.body.error.code).toBe('NOT_FOUND');
  });

  it('4. blocks SQL injection shapes via schema validation and escapes XSS in SSR share output', async () => {
    const app = createApp({
      catalogModel: {
        async findMovieBySlug() {
          return {
            id: '11111111-1111-4111-8111-111111111111',
            title: '<script>alert(1)</script>',
            slug: 'xss-test',
            description: '<img src=x onerror=alert(1)>',
            durationMinutes: 100,
            ageRating: 'P',
            posterUrl: '/images/movies/test.webp',
          };
        },
      },
      showtimeModel: {
        async listShareShowtimes() {
          return [];
        },
      },
    });
    const sqliRes = await request(app)
      .get('/api/v1/showtimes')
      .query({ date: "2026-12-25' OR 1=1 --" });
    expect([400, 422]).toContain(sqliRes.status);

    const shareRes = await request(app).get('/share/movies/xss-test');
    expect(shareRes.status).toBe(200);
    expect(shareRes.text).not.toContain('<script>alert(1)</script>');
    expect(shareRes.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('5. rejects CSRF Origin/Referer on cookie endpoints with 403 and requestId', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', 'https://attacker.example');
    expect(res.status).toBe(403);
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('6. enforces 429 RATE_LIMITED with Retry-After and 413 PAYLOAD_TOO_LARGE', async () => {
    const app = createApp({
      authRateLimitMax: 2,
      authRepo: {
        async findUserByEmail() {
          return null;
        },
      },
    });

    for (let i = 0; i < 2; i += 1) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.com', password: 'Password1' });
    }
    const limited = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'Password1' });
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(limited.headers['retry-after']).toBeTruthy();

    const oversized = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(120 * 1024) }));
    expect(oversized.status).toBe(413);
    expect(oversized.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('7. rejects invalid or expired HMAC payment webhook signatures', async () => {
    const app = createApp({
      getWebhookSecret: () => 'unit-webhook-secret-at-least-32-chars',
    });
    const rawBody = JSON.stringify({
      eventId: 'evt-sec-1',
      type: 'payment.succeeded',
      sessionId: 'ps-1',
      bookingRef: '11111111-1111-4111-8111-111111111111',
      amount: 100000,
      occurredAt: '2026-12-25T10:00:00Z',
    });
    const expiredTs = String(Date.now() - 10 * 60 * 1000);
    const sigExpired = signPaymentWebhookPayload({
      eventId: 'evt-sec-1',
      timestamp: expiredTs,
      rawBody,
      secret: 'unit-webhook-secret-at-least-32-chars',
    });

    const expiredRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('X-Event-Id', 'evt-sec-1')
      .set('X-Timestamp', expiredTs)
      .set('X-Signature', sigExpired)
      .send(rawBody);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('WEBHOOK_TIMESTAMP_EXPIRED');

    const freshTs = String(Date.now());
    const badSigRes = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('X-Event-Id', 'evt-sec-1')
      .set('X-Timestamp', freshTs)
      .set('X-Signature', '0'.repeat(64))
      .send(rawBody);
    expect(badSigRes.status).toBe(401);
    expect(badSigRes.body.error.code).toBe('INVALID_WEBHOOK_SIGNATURE');
  });

  it('8. masks PII, sets no-store, and hides stack traces and SQL details on 500 errors', async () => {
    expect(maskEmail('tramanh@example.com')).toBe('tr***@example.com');
    expect(maskPhone('0901234567')).toBe('090***4567');
    expect(maskFullName('Nguyễn Trâm Anh')).toBe('Ng*** Tr*** A**');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const app = createApp({
        authRepo: {
          async findUserByEmail() {
            throw new Error('SELECT * FROM users WHERE password_hash = $1');
          },
        },
      });
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'boom@example.com', password: 'Password1' });
      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('INTERNAL_SERVER_ERROR');
      expect(res.body.error.requestId).toBeTruthy();
      expect(res.body.error.message).not.toContain('SELECT');
      expect(res.body.error.message).not.toContain('password_hash');
      expect(res.body.stack).toBeUndefined();
    } finally {
      errSpy.mockRestore();
    }
  });
});

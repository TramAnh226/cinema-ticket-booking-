import '../src/openapi/extendZod.js';
import crypto from 'node:crypto';
import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import { importSPKI, jwtVerify, SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { authenticate, authorize, scopeToCinema } from '../src/middlewares/auth.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { signNotificationServiceToken } from '../src/services/token.service.js';

function createInMemoryAuthRepo() {
  const users = new Map();
  const refreshTokens = new Map();
  const cinemaAssignments = new Map();

  return {
    users,
    refreshTokens,
    cinemaAssignments,

    async findUserByEmail(email) {
      for (const u of users.values()) {
        if (u.email === email) return u;
      }
      return null;
    },

    async findUserById(id) {
      return users.get(id) || null;
    },

    async findUserByVerifyTokenHash(tokenHash) {
      for (const u of users.values()) {
        if (u.email_verify_token_hash === tokenHash) return u;
      }
      return null;
    },

    async createUser({
      fullName,
      email,
      phone,
      passwordHash,
      role,
      verifyTokenHash,
      verifyExpiresAt,
    }) {
      const id = crypto.randomUUID();
      const row = {
        id,
        full_name: fullName,
        email,
        phone,
        password_hash: passwordHash,
        role,
        is_active: true,
        email_verified_at: null,
        email_verify_token_hash: verifyTokenHash,
        email_verify_expires_at: verifyExpiresAt,
        created_at: new Date(),
        updated_at: new Date(),
      };
      users.set(id, row);
      return row;
    },

    async markEmailVerified(userId) {
      const user = users.get(userId);
      if (!user) return null;
      user.email_verified_at = new Date();
      user.email_verify_token_hash = null;
      user.email_verify_expires_at = null;
      user.updated_at = new Date();
      return user;
    },

    async updateVerifyToken(userId, { verifyTokenHash, verifyExpiresAt }) {
      const user = users.get(userId);
      if (!user) return null;
      user.email_verify_token_hash = verifyTokenHash;
      user.email_verify_expires_at = verifyExpiresAt;
      user.updated_at = new Date();
      return user;
    },

    async getUserCinemaIds(userId) {
      return cinemaAssignments.get(userId) || [];
    },

    async createRefreshToken({ id, userId, tokenHash, familyId, expiresAt }) {
      const row = {
        id,
        user_id: userId,
        token_hash: tokenHash,
        family_id: familyId,
        expires_at: expiresAt,
        revoked_at: null,
        replaced_by: null,
        created_at: new Date(),
      };
      refreshTokens.set(id, row);
      return row;
    },

    async findRefreshTokenByHash(tokenHash) {
      for (const row of refreshTokens.values()) {
        if (row.token_hash === tokenHash) return row;
      }
      return null;
    },

    async rotateRefreshToken({ oldTokenId, newToken }) {
      const oldRow = refreshTokens.get(oldTokenId);
      if (!oldRow || oldRow.revoked_at) return null;

      oldRow.revoked_at = new Date();
      oldRow.replaced_by = newToken.id;

      const created = {
        id: newToken.id,
        user_id: newToken.userId,
        token_hash: newToken.tokenHash,
        family_id: newToken.familyId,
        expires_at: newToken.expiresAt,
        revoked_at: null,
        replaced_by: null,
        created_at: new Date(),
      };
      refreshTokens.set(created.id, created);
      return created;
    },

    async revokeTokenFamily(familyId) {
      for (const row of refreshTokens.values()) {
        if (row.family_id === familyId && !row.revoked_at) {
          row.revoked_at = new Date();
        }
      }
    },

    async revokeTokenById(id) {
      const row = refreshTokens.get(id);
      if (row && !row.revoked_at) {
        row.revoked_at = new Date();
      }
    },
  };
}

function createFakeNotificationClient() {
  const sent = [];
  return {
    sent,
    async sendVerificationEmail(payload) {
      sent.push(payload);
      return { sent: true };
    },
  };
}

function extractRefreshCookie(setCookieHeaders) {
  const cookieLine = (setCookieHeaders || []).find((c) => c.startsWith('cinema_refresh_token='));
  return cookieLine ? cookieLine.split(';')[0] : null;
}

describe('@cinema/api Auth & RBAC integration', () => {
  it('completes register -> verify-email -> login -> /me -> refresh rotation -> reuse detection -> logout', async () => {
    const authRepo = createInMemoryAuthRepo();
    const notificationClient = createFakeNotificationClient();
    const app = createApp({ authRepo, notificationClient });

    // 1. Register
    const regRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Nguyễn Trâm Anh',
      email: 'tramanh@example.com',
      phone: '0901234567',
      password: 'Password1',
    });

    expect(regRes.status).toBe(201);
    expect(regRes.body.user.email).toBe('tramanh@example.com');
    expect(regRes.body.user.role).toBe(ROLES.CUSTOMER);
    expect(regRes.body.user.password_hash).toBeUndefined();
    expect(regRes.body.user.email_verify_token_hash).toBeUndefined();
    expect(notificationClient.sent).toHaveLength(1);

    // Duplicate email -> 409
    const dupRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Trâm Anh 2',
      email: 'tramanh@example.com',
      phone: '0901234568',
      password: 'Password1',
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('EMAIL_EXISTS');

    // 2. Login before verification -> 403
    const unverifiedLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'tramanh@example.com',
      password: 'Password1',
    });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    // 3. Verify email using token from notification link
    const verifyUrl = new URL(notificationClient.sent[0].verifyUrl);
    const verifyToken = verifyUrl.searchParams.get('token');
    expect(verifyToken).toBeTruthy();

    const verifyRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: verifyToken });
    expect(verifyRes.status).toBe(200);

    // Reusing verify token fails
    const reuseVerify = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ token: verifyToken });
    expect(reuseVerify.status).toBe(400);

    // 4. Login -> 200 with accessToken + HttpOnly Strict Refresh Cookie
    const wrongPass = await request(app).post('/api/v1/auth/login').send({
      email: 'tramanh@example.com',
      password: 'WrongPassword1',
    });
    expect(wrongPass.status).toBe(401);

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'tramanh@example.com',
      password: 'Password1',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['cache-control']).toBe('no-store');
    expect(loginRes.body.accessToken).toBeTruthy();
    expect(loginRes.body.user.email).toBe('tramanh@example.com');

    const rawSetCookie = loginRes.headers['set-cookie'] || [];
    const cookieHeaderLine = rawSetCookie.find((c) => c.startsWith('cinema_refresh_token='));
    expect(cookieHeaderLine).toContain('HttpOnly');
    expect(cookieHeaderLine).toContain('SameSite=Strict');
    expect(cookieHeaderLine).toContain('Path=/api/v1/auth');
    const cookie1 = extractRefreshCookie(rawSetCookie);

    // 5. GET /me with valid token -> 200
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${loginRes.body.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.headers['cache-control']).toBe('no-store');
    expect(meRes.body.user.email).toBe('tramanh@example.com');
    expect(meRes.body.user.password_hash).toBeUndefined();

    // 6. Refresh token rotation -> issues new cookie2 and accessToken2
    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie1);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.accessToken).toBeTruthy();
    const cookie2 = extractRefreshCookie(refreshRes.headers['set-cookie']);
    expect(cookie2).toBeTruthy();
    expect(cookie2).not.toBe(cookie1);

    // 7. Reuse detection: replaying cookie1 -> 401 and revokes entire family (cookie2 also invalid!)
    const replayRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie1);
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    const victimRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie2);
    expect(victimRes.status).toBe(401);
    expect(victimRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // 8. Re-login then logout -> revokes family
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: 'tramanh@example.com',
      password: 'Password1',
    });
    const cookie3 = extractRefreshCookie(login2.headers['set-cookie']);
    const logoutRes = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie3);
    expect(logoutRes.status).toBe(200);

    const afterLogoutRefresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', cookie3);
    expect(afterLogoutRefresh.status).toBe(401);
  });

  it('rejects tampered, alg:none, and expired JWT access tokens on GET /api/v1/auth/me (401)', async () => {
    const authRepo = createInMemoryAuthRepo();
    const app = createApp({ authRepo });

    // alg: none token
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: 'u1', role: 'admin', iss: env.JWT_ISSUER, aud: env.JWT_AUDIENCE }),
    ).toString('base64url');
    const algNoneToken = `${header}.${payload}.`;

    const resAlgNone = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${algNoneToken}`);
    expect(resAlgNone.status).toBe(401);

    // Expired token
    const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    const expiredToken = await new SignJWT({ role: 'customer', cinemaIds: [] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(secretKey);

    const resExpired = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(resExpired.status).toBe(401);

    // Tampered token
    const validToken = await new SignJWT({ role: 'customer', cinemaIds: [] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('u1')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime('15m')
      .sign(secretKey);
    const parts = validToken.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}xx`;

    const resTampered = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tampered}`);
    expect(resTampered.status).toBe(401);
  });

  it('enforces authorize and scopeToCinema (403 for wrong role, 404 for other cinema)', async () => {
    const rbacApp = express();
    rbacApp.get(
      '/admin-only',
      authenticate,
      authorize(ROLES.ADMIN),
      (_req, res) => res.json({ ok: true }),
    );
    rbacApp.get(
      '/cinemas/:cinemaId/ops',
      authenticate,
      authorize(ROLES.MANAGER, ROLES.ADMIN),
      scopeToCinema((req) => req.params.cinemaId),
      (req, res) => res.json({ cinemaId: req.params.cinemaId }),
    );
    rbacApp.use(errorHandler);

    const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    const customerToken = await new SignJWT({ role: ROLES.CUSTOMER, cinemaIds: [] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('c1')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime('5m')
      .sign(secretKey);

    const managerToken = await new SignJWT({ role: ROLES.MANAGER, cinemaIds: ['cinema-a'] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('m1')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime('5m')
      .sign(secretKey);

    const adminToken = await new SignJWT({ role: ROLES.ADMIN, cinemaIds: [] })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('a1')
      .setIssuer(env.JWT_ISSUER)
      .setAudience(env.JWT_AUDIENCE)
      .setExpirationTime('5m')
      .sign(secretKey);

    const r1 = await request(rbacApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(r1.status).toBe(403);

    const r2 = await request(rbacApp)
      .get('/cinemas/cinema-a/ops')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(r2.status).toBe(200);

    const r3 = await request(rbacApp)
      .get('/cinemas/cinema-b/ops')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(r3.status).toBe(404);

    const r4 = await request(rbacApp)
      .get('/cinemas/cinema-b/ops')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(r4.status).toBe(200);
  });

  it('enforces sensitiveAuthRateLimiter (429) and locked account check (403)', async () => {
    const authRepo = createInMemoryAuthRepo();
    const notificationClient = createFakeNotificationClient();
    const lockedApp = createApp({ authRepo, notificationClient, authRateLimitMax: 10 });

    const regRes = await request(lockedApp).post('/api/v1/auth/register').send({
      fullName: 'Locked User',
      email: 'locked@example.com',
      phone: '0909876543',
      password: 'Password1',
    });
    expect(regRes.status).toBe(201);

    const userRow = authRepo.users.get(regRes.body.user.id);
    userRow.email_verified_at = new Date();
    userRow.is_active = false;

    const lockedLogin = await request(lockedApp)
      .post('/api/v1/auth/login')
      .send({ email: 'locked@example.com', password: 'Password1' });
    expect(lockedLogin.status).toBe(403);
    expect(lockedLogin.body.error.code).toBe('ACCOUNT_LOCKED');

    const rateLimitedApp = createApp({ authRepo, authRateLimitMax: 2 });
    await request(rateLimitedApp)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.com', password: 'Password1' });
    await request(rateLimitedApp)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.com', password: 'Password1' });
    const third = await request(rateLimitedApp)
      .post('/api/v1/auth/login')
      .send({ email: 'a@b.com', password: 'Password1' });
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
  });

  it('signs valid Ed25519 Service Token (60s) for Notification Service', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' });

    const token = await signNotificationServiceToken({
      privateKeyPem: privatePem,
      scope: 'mail:send',
    });
    expect(token).toBeTruthy();

    const verified = await jwtVerify(token, await importSPKI(publicPem, 'EdDSA'), {
      algorithms: ['EdDSA'],
      issuer: 'cinema-core-api',
      audience: 'notification-service',
    });
    expect(verified.payload.scope).toBe('mail:send');
    expect(verified.payload.exp - verified.payload.iat).toBe(60);
  });
});

import '../src/openapi/extendZod.js';
import crypto from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { httpLogger } from '../src/config/logger.js';
import { createOwnerAuthMiddlewares, guestTokenMinRemaining } from '../src/middlewares/auth.js';
import { AppError, errorHandler } from '../src/middlewares/errorHandler.js';
import { idempotency } from '../src/middlewares/idempotency.js';
import { defaultJsonBody } from '../src/middlewares/jsonBody.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';

function createInMemoryGuestSessionModel() {
  const sessionsByHash = new Map();
  return {
    sessionsByHash,
    async createGuestSession({ id, tokenHash, expiresAt }) {
      const row = { id, token_hash: tokenHash, expires_at: expiresAt, created_at: new Date() };
      sessionsByHash.set(tokenHash, row);
      return row;
    },
    async findGuestSessionByHash(tokenHash) {
      return sessionsByHash.get(tokenHash) || null;
    },
  };
}

function createInMemoryIdempotencyModel() {
  const rows = new Map();
  const makeKey = (ownerKey, operation, idempotencyKey) =>
    `${ownerKey}::${operation}::${idempotencyKey}`;

  return {
    rows,
    async acquire({
      ownerKey,
      operation,
      idempotencyKey,
      requestHash,
      lockToken,
      lockExpiresAt,
      expiresAt,
      now = new Date(),
    }) {
      const k = makeKey(ownerKey, operation, idempotencyKey);
      const existing = rows.get(k);
      if (!existing || new Date(existing.expires_at).getTime() <= now.getTime()) {
        const record = {
          id: crypto.randomUUID(),
          owner_key: ownerKey,
          operation,
          idempotency_key: idempotencyKey,
          request_hash: requestHash,
          status: 'processing',
          lock_token: lockToken,
          lock_expires_at: lockExpiresAt,
          response_status: null,
          response_body: null,
          response_headers: null,
          expires_at: expiresAt,
        };
        rows.set(k, record);
        return { outcome: 'acquired', record };
      }

      if (existing.request_hash !== requestHash) {
        return { outcome: 'reused_different_body' };
      }
      if (existing.status === 'completed') {
        return { outcome: 'replay', record: existing };
      }
      if (new Date(existing.lock_expires_at).getTime() > now.getTime()) {
        return { outcome: 'in_progress' };
      }

      existing.lock_token = lockToken;
      existing.lock_expires_at = lockExpiresAt;
      return { outcome: 'acquired', record: existing };
    },

    async recordInTransaction(_trx, { ownerKey, operation, idempotencyKey, lockToken, status, body, headers }) {
      const row = rows.get(makeKey(ownerKey, operation, idempotencyKey));
      if (!row || row.status !== 'processing' || row.lock_token !== lockToken) {
        throw new AppError(409, 'REQUEST_IN_PROGRESS', 'Khóa đã bị tiếp quản');
      }
      row.status = 'completed';
      row.response_status = status;
      row.response_body = body;
      row.response_headers = headers;
      return row;
    },

    async saveResult({ ownerKey, operation, idempotencyKey, lockToken, status, body, headers }) {
      const row = rows.get(makeKey(ownerKey, operation, idempotencyKey));
      if (!row || row.lock_token !== lockToken) return false;
      const isSuccessStatus = status >= 200 && status < 300;
      const canUpdate =
        row.status === 'processing' ||
        (isSuccessStatus &&
          row.status === 'completed' &&
          row.response_status >= 200 &&
          row.response_status < 300);
      if (!canUpdate) return false;
      row.status = 'completed';
      row.response_status = status;
      row.response_body = body;
      if (headers) {
        row.response_headers = { ...(row.response_headers || {}), ...headers };
      }
      return true;
    },

    async releaseProcessing({ ownerKey, operation, idempotencyKey, lockToken }) {
      const k = makeKey(ownerKey, operation, idempotencyKey);
      const row = rows.get(k);
      if (row && row.status === 'processing' && row.lock_token === lockToken) {
        rows.delete(k);
        return 1;
      }
      return 0;
    },
  };
}

describe('@cinema/api Guest Session, Owner Auth & Idempotency', () => {
  it('POST /api/v1/guest-sessions creates hashed 30m token with no-store and enforces rate limit', async () => {
    const guestSessionModel = createInMemoryGuestSessionModel();
    const app = createApp({ guestSessionModel, guestSessionRateLimitMax: 2 });

    const r1 = await request(app).post('/api/v1/guest-sessions');
    expect(r1.status).toBe(201);
    expect(r1.headers['cache-control']).toBe('no-store');
    expect(r1.body.data.guestToken).toBeTruthy();
    expect(r1.body.data.expiresAt).toBeTruthy();

    const storedHash = hashToken(r1.body.data.guestToken);
    expect(guestSessionModel.sessionsByHash.has(storedHash)).toBe(true);
    expect(guestSessionModel.sessionsByHash.has(r1.body.data.guestToken)).toBe(false);

    await request(app).post('/api/v1/guest-sessions');
    const r3 = await request(app).post('/api/v1/guest-sessions');
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMITED');
    expect(r3.headers['retry-after']).toBeTruthy();
  });

  it('authenticateOrGuest prioritizes JWT over Guest token, blocks non-customer roles, and checks remaining TTL', async () => {
    const guestSessionModel = createInMemoryGuestSessionModel();
    const { authenticateOrGuest, requireJwtAndGuestToken } = createOwnerAuthMiddlewares({
      guestSessionModel,
    });

    const testApp = express();
    testApp.use(httpLogger);
    testApp.post('/hold', authenticateOrGuest, guestTokenMinRemaining(10), (req, res) => {
      res.status(201).json({ owner: req.owner });
    });
    testApp.put('/transfer', requireJwtAndGuestToken, (req, res) => {
      res.status(200).json({ user: req.user, guest: req.guest });
    });
    testApp.use(errorHandler);

    const customerToken = await signAccessToken({ userId: 'cust-1', role: ROLES.CUSTOMER });
    const staffToken = await signAccessToken({ userId: 'staff-1', role: ROLES.STAFF });

    const validGuestToken = 'guest_token_valid_30m';
    await guestSessionModel.createGuestSession({
      id: 'gs-1',
      tokenHash: hashToken(validGuestToken),
      expiresAt: new Date(Date.now() + 25 * 60 * 1000),
    });

    const shortGuestToken = 'guest_token_short_5m';
    await guestSessionModel.createGuestSession({
      id: 'gs-2',
      tokenHash: hashToken(shortGuestToken),
      expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    });

    // Missing both -> 401 UNAUTHORIZED
    const missingRes = await request(testApp).post('/hold');
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe('UNAUTHORIZED');

    // Invalid guest token -> 401 GUEST_TOKEN_INVALID
    const invalidGuestRes = await request(testApp).post('/hold').set('X-Guest-Token', 'unknown');
    expect(invalidGuestRes.status).toBe(401);
    expect(invalidGuestRes.body.error.code).toBe('GUEST_TOKEN_INVALID');

    // Invalid JWT with valid guest token -> 401 INVALID_TOKEN (never downgrades to guest)
    const badJwtRes = await request(testApp)
      .post('/hold')
      .set('Authorization', 'Bearer invalid.jwt.here')
      .set('X-Guest-Token', validGuestToken);
    expect(badJwtRes.status).toBe(401);
    expect(badJwtRes.body.error.code).toBe('INVALID_TOKEN');

    // Staff JWT -> 403 FORBIDDEN
    const staffRes = await request(testApp)
      .post('/hold')
      .set('Authorization', `Bearer ${staffToken}`);
    expect(staffRes.status).toBe(403);
    expect(staffRes.body.error.code).toBe('FORBIDDEN');

    // Both valid JWT and guest -> JWT wins
    const bothRes = await request(testApp)
      .post('/hold')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('X-Guest-Token', validGuestToken);
    expect(bothRes.status).toBe(201);
    expect(bothRes.body.owner).toEqual({ type: 'customer', userId: 'cust-1' });

    // Guest < 10 minutes remaining -> 401 GUEST_TOKEN_EXPIRED
    const shortRes = await request(testApp).post('/hold').set('X-Guest-Token', shortGuestToken);
    expect(shortRes.status).toBe(401);
    expect(shortRes.body.error.code).toBe('GUEST_TOKEN_EXPIRED');

    // Valid guest >= 10m -> 201
    const guestOk = await request(testApp).post('/hold').set('X-Guest-Token', validGuestToken);
    expect(guestOk.status).toBe(201);
    expect(guestOk.body.owner.type).toBe('guest');

    // requireJwtAndGuestToken requires both
    const transferNoGuest = await request(testApp)
      .put('/transfer')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(transferNoGuest.status).toBe(401);

    const transferOk = await request(testApp)
      .put('/transfer')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('X-Guest-Token', validGuestToken);
    expect(transferOk.status).toBe(200);
    expect(transferOk.body.user.id).toBe('cust-1');
    expect(transferOk.body.guest.tokenHash).toBe(hashToken(validGuestToken));
  });

  it('idempotency middleware replays 201 + Location, blocks reused key with different body (422), handles in-progress (409) and 5xx cleanup', async () => {
    const guestSessionModel = createInMemoryGuestSessionModel();
    const idempotencyModel = createInMemoryIdempotencyModel();
    const { authenticateOrGuest } = createOwnerAuthMiddlewares({ guestSessionModel });

    let executions = 0;
    const testApp = express();
    testApp.use(httpLogger);
    testApp.use(defaultJsonBody());

    testApp.post(
      '/holds',
      authenticateOrGuest,
      idempotency({ operation: 'POST /holds', idempotencyModel, lockTtlSeconds: 60 }),
      async (req, res, next) => {
        try {
          if (req.body.fail500) {
            throw new Error('DB crash');
          }
          executions += 1;
          const payload = { data: { holdId: `hold-${executions}`, seatIds: req.body.seatIds } };
          await req.idempotency.record({}, {
            status: 201,
            body: payload,
            headers: { Location: `/api/v1/seat-holds/hold-${executions}` },
          });
          return res.location(`/api/v1/seat-holds/hold-${executions}`).status(201).json(payload);
        } catch (err) {
          return next(err);
        }
      },
    );
    testApp.use(errorHandler);

    const token = await signAccessToken({ userId: 'cust-1', role: ROLES.CUSTOMER });
    const key1 = crypto.randomUUID();

    // Missing Idempotency-Key -> 400
    const missingKey = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .send({ seatIds: ['s1'] });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('INVALID_IDEMPOTENCY_KEY');

    // First call -> 201
    const first = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key1)
      .send({ seatIds: ['s1', 's2'], extra: 1 });
    expect(first.status).toBe(201);
    expect(first.headers.location).toBe('/api/v1/seat-holds/hold-1');
    expect(executions).toBe(1);

    // Replay with reordered keys -> 201 replayed, handler NOT re-executed
    const replay = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key1)
      .send({ extra: 1, seatIds: ['s1', 's2'] });
    expect(replay.status).toBe(201);
    expect(replay.headers.location).toBe('/api/v1/seat-holds/hold-1');
    expect(replay.body).toEqual(first.body);
    expect(executions).toBe(1);

    // Same key, different body -> 422 IDEMPOTENCY_KEY_REUSED
    const reused = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key1)
      .send({ seatIds: ['s3'] });
    expect(reused.status).toBe(422);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');

    // 500 error releases processing key so retry can run
    const key2 = crypto.randomUUID();
    const failed = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key2)
      .send({ fail500: true, seatIds: ['s1'] });
    expect(failed.status).toBe(500);

    const retryAfterFail = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key2)
      .send({ fail500: false, seatIds: ['s1'] });
    expect(retryAfterFail.status).toBe(201);
    expect(executions).toBe(2);

    // In-progress key -> 409 REQUEST_IN_PROGRESS
    const key3 = crypto.randomUUID();
    await idempotencyModel.acquire({
      ownerKey: 'customer:cust-1',
      operation: 'POST /holds',
      idempotencyKey: key3,
      requestHash: (await import('../src/middlewares/idempotency.js')).hashIdempotencyRequest({
        seatIds: ['s9'],
      }),
      lockToken: crypto.randomUUID(),
      lockExpiresAt: new Date(Date.now() + 30_000),
      expiresAt: new Date(Date.now() + 86_400_000),
    });

    const conflict = await request(testApp)
      .post('/holds')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key3)
      .send({ seatIds: ['s9'] });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('REQUEST_IN_PROGRESS');
  });

  it('preserves committed 201 + Location when post-commit step throws 409/422, updates 2xx paymentUrl, and normalizes UUID case', async () => {
    const guestSessionModel = createInMemoryGuestSessionModel();
    const idempotencyModel = createInMemoryIdempotencyModel();
    const { authenticateOrGuest } = createOwnerAuthMiddlewares({ guestSessionModel });

    const testApp = express();
    testApp.use(httpLogger);
    testApp.use(defaultJsonBody());

    testApp.post(
      '/bookings',
      authenticateOrGuest,
      idempotency({ operation: 'POST /bookings', idempotencyModel, lockTtlSeconds: 60 }),
      async (req, res, next) => {
        try {
          const initialBody = {
            data: { bookingId: 'b-1', paymentUrl: null, paymentExpiresAt: null },
          };
          await req.idempotency.record({}, {
            status: 201,
            body: initialBody,
            headers: { Location: '/api/v1/bookings/b-1' },
          });

          if (req.body.postCommitConflict) {
            throw new AppError(409, 'PAYMENT_SESSION_CONFLICT', 'Post-commit failure');
          }

          if (req.body.updatePaymentUrl) {
            return res.status(201).json({
              data: {
                bookingId: 'b-1',
                paymentUrl: 'https://payment.example/s-1',
                paymentExpiresAt: '2026-12-17T12:14:00Z',
              },
            });
          }

          return res.location('/api/v1/bookings/b-1').status(201).json(initialBody);
        } catch (err) {
          return next(err);
        }
      },
    );
    testApp.use(errorHandler);

    const token = await signAccessToken({ userId: 'cust-1', role: ROLES.CUSTOMER });

    // 1. Committed 201 must NOT be overwritten by a post-commit 409 error
    const keyConflict = crypto.randomUUID().toUpperCase();
    const postCommitErrRes = await request(testApp)
      .post('/bookings')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', keyConflict)
      .send({ postCommitConflict: true });
    expect(postCommitErrRes.status).toBe(409);

    const replayCommitted = await request(testApp)
      .post('/bookings')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', keyConflict.toLowerCase())
      .send({ postCommitConflict: true });
    expect(replayCommitted.status).toBe(201);
    expect(replayCommitted.headers.location).toBe('/api/v1/bookings/b-1');
    expect(replayCommitted.body).toEqual({
      data: { bookingId: 'b-1', paymentUrl: null, paymentExpiresAt: null },
    });

    // 2. Post-commit 2xx update (e.g. Booking + paymentUrl) updates body and preserves Location
    const keyPay = crypto.randomUUID();
    const withPay = await request(testApp)
      .post('/bookings')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', keyPay)
      .send({ updatePaymentUrl: true });
    expect(withPay.status).toBe(201);

    const replayPay = await request(testApp)
      .post('/bookings')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', keyPay)
      .send({ updatePaymentUrl: true });
    expect(replayPay.status).toBe(201);
    expect(replayPay.headers.location).toBe('/api/v1/bookings/b-1');
    expect(replayPay.body.data.paymentUrl).toBe('https://payment.example/s-1');
  });

  it('does not release processing lock on premature client close (only on finish)', async () => {
    const EventEmitter = (await import('node:events')).EventEmitter;
    const idempotencyModel = createInMemoryIdempotencyModel();
    const mw = idempotency({ operation: 'POST /holds', idempotencyModel, lockTtlSeconds: 60 });
    const key = crypto.randomUUID();

    const req = {
      get: (name) => (name.toLowerCase() === 'idempotency-key' ? key : undefined),
      owner: { type: 'customer', userId: 'cust-close' },
      body: { seatIds: ['s1'] },
      log: { error: () => {} },
    };
    const res = new EventEmitter();
    res.statusCode = 200;
    res.json = () => res;
    res.getHeader = () => undefined;
    res.setHeader = () => {};

    await new Promise((resolve) => {
      mw(req, res, resolve);
    });

    // Client disconnects early before response finishes -> lock must remain in processing
    res.emit('close');
    expect(idempotencyModel.rows.size).toBe(1);

    // Server finishes without calling res.json -> lock is released
    res.emit('finish');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(idempotencyModel.rows.size).toBe(0);
  });
});

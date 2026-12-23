// Run explicitly with npm run test:guest-idempotency:db --workspace=@cinema/api.
import '../src/openapi/extendZod.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { httpLogger } from '../src/config/logger.js';
import { createOwnerAuthMiddlewares } from '../src/middlewares/auth.js';
import { AppError, errorHandler } from '../src/middlewares/errorHandler.js';
import { idempotency } from '../src/middlewares/idempotency.js';
import { defaultJsonBody } from '../src/middlewares/jsonBody.js';
import { createKnexGuestSessionModel } from '../src/models/guestSession.model.js';
import { createKnexIdempotencyModel } from '../src/models/idempotency.model.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';

const connection = process.env.GUEST_IDEMPOTENCY_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error(
    'Set GUEST_IDEMPOTENCY_TEST_DATABASE_URL to a dedicated database ending in _test',
  );
}

const schema = `guest_idem_test_${randomUUID().replaceAll('-', '')}`;
const admin = createKnex({ client: 'pg', connection, pool: { min: 0, max: 1 } });
const db = createKnex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  pool: { min: 0, max: 2 },
  migrations: {
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});

const requiredMigrations = [
  '202612150001_create_guest_sessions.js',
  '202612150002_create_idempotency_keys.js',
];

const guestSessionModel = createKnexGuestSessionModel(db);
const idempotencyModel = createKnexIdempotencyModel(db);

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  for (const name of requiredMigrations) {
    await db.migrate.up({ name });
  }
});

afterAll(async () => {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
});

beforeEach(async () => {
  await db('idempotency_keys').delete();
  await db('guest_sessions').delete();
});

test('guest_sessions & idempotency_keys migrations roll back and re-apply cleanly', async () => {
  await db.migrate.down({ name: '202612150002_create_idempotency_keys.js' });
  await db.migrate.down({ name: '202612150001_create_guest_sessions.js' });
  assert.equal(await db.schema.hasTable('idempotency_keys'), false);
  assert.equal(await db.schema.hasTable('guest_sessions'), false);

  for (const name of requiredMigrations) {
    await db.migrate.up({ name });
  }
  assert.equal(await db.schema.hasTable('guest_sessions'), true);
  assert.equal(await db.schema.hasTable('idempotency_keys'), true);
});

test('createKnexGuestSessionModel stores SHA-256 hash and cleans up expired sessions', async () => {
  const app = createApp({ guestSessionModel });
  const res = await request(app).post('/api/v1/guest-sessions');
  assert.equal(res.status, 201);

  const token = res.body.data.guestToken;
  const found = await guestSessionModel.findGuestSessionByHash(hashToken(token));
  assert.ok(found);
  assert.equal(found.token_hash, hashToken(token));
  assert.equal(await guestSessionModel.findGuestSessionByHash(token), undefined);

  await guestSessionModel.createGuestSession({
    id: randomUUID(),
    tokenHash: 'expired_hash_test',
    expiresAt: new Date(Date.now() - 60_000),
  });
  const deleted = await guestSessionModel.deleteExpiredGuestSessions(new Date());
  assert.equal(deleted, 1);
});

test('createKnexIdempotencyModel preserves committed 201 on post-commit 409/422 and updates 2xx paymentUrl', async () => {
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
          data: { bookingId: 'b-pg-1', paymentUrl: null, paymentExpiresAt: null },
        };
        await db.transaction(async (trx) => {
          await req.idempotency.record(trx, {
            status: 201,
            body: initialBody,
            headers: { Location: '/api/v1/bookings/b-pg-1' },
          });
        });

        if (req.body.failAfterCommit) {
          throw new AppError(409, 'POST_COMMIT_ERR', 'Lỗi sau khi đã commit');
        }

        if (req.body.withPaymentUrl) {
          return res.status(201).json({
            data: {
              bookingId: 'b-pg-1',
              paymentUrl: 'https://payment.example/pg-1',
              paymentExpiresAt: '2026-12-17T12:14:00Z',
            },
          });
        }

        return res.status(201).json(initialBody);
      } catch (err) {
        return next(err);
      }
    },
  );
  testApp.use(errorHandler);

  const token = await signAccessToken({ userId: randomUUID(), role: ROLES.CUSTOMER });

  // 1. Committed 201 must survive a post-commit 409 error and keep Location header
  const key1 = randomUUID().toUpperCase();
  const errRes = await request(testApp)
    .post('/bookings')
    .set('Authorization', `Bearer ${token}`)
    .set('Idempotency-Key', key1)
    .send({ failAfterCommit: true });
  assert.equal(errRes.status, 409);

  const replay1 = await request(testApp)
    .post('/bookings')
    .set('Authorization', `Bearer ${token}`)
    .set('Idempotency-Key', key1.toLowerCase())
    .send({ failAfterCommit: true });
  assert.equal(replay1.status, 201);
  assert.equal(replay1.headers.location, '/api/v1/bookings/b-pg-1');
  assert.equal(replay1.body.data.paymentUrl, null);

  // 2. Post-commit 2xx update replaces body with paymentUrl and preserves Location
  const key2 = randomUUID();
  const okRes = await request(testApp)
    .post('/bookings')
    .set('Authorization', `Bearer ${token}`)
    .set('Idempotency-Key', key2)
    .send({ withPaymentUrl: true });
  assert.equal(okRes.status, 201);

  const replay2 = await request(testApp)
    .post('/bookings')
    .set('Authorization', `Bearer ${token}`)
    .set('Idempotency-Key', key2)
    .send({ withPaymentUrl: true });
  assert.equal(replay2.status, 201);
  assert.equal(replay2.headers.location, '/api/v1/bookings/b-pg-1');
  assert.equal(replay2.body.data.paymentUrl, 'https://payment.example/pg-1');
});

test('createKnexIdempotencyModel allows lock takeover after 60s expiry and blocks stale owner', async () => {
  const ownerKey = `customer:${randomUUID()}`;
  const operation = 'POST /api/v1/bookings';
  const idempotencyKey = randomUUID();
  const requestHash = 'a'.repeat(64);
  const differentHash = 'b'.repeat(64);
  const lockToken1 = randomUUID();
  const lockToken2 = randomUUID();
  const now = new Date();
  const lockExpiresAt = new Date(now.getTime() + 60_000);
  const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // 1. Request 1 acquires the processing lock
  const firstAcquire = await idempotencyModel.acquire({
    ownerKey,
    operation,
    idempotencyKey,
    requestHash,
    lockToken: lockToken1,
    lockExpiresAt,
    expiresAt,
    now,
  });
  assert.equal(firstAcquire.outcome, 'acquired');
  assert.equal(firstAcquire.record.status, 'processing');
  assert.equal(firstAcquire.record.lock_token, lockToken1);

  // 2. While lock is active: same hash -> in_progress, different hash -> reused_different_body
  const inProgress = await idempotencyModel.acquire({
    ownerKey,
    operation,
    idempotencyKey,
    requestHash,
    lockToken: randomUUID(),
    lockExpiresAt,
    expiresAt,
    now,
  });
  assert.equal(inProgress.outcome, 'in_progress');

  const reused = await idempotencyModel.acquire({
    ownerKey,
    operation,
    idempotencyKey,
    requestHash: differentHash,
    lockToken: randomUUID(),
    lockExpiresAt,
    expiresAt,
    now,
  });
  assert.equal(reused.outcome, 'reused_different_body');

  const stillLocked = await db('idempotency_keys')
    .where({ owner_key: ownerKey, operation, idempotency_key: idempotencyKey })
    .first();
  assert.equal(stillLocked.lock_token, lockToken1);

  // 3. Move lock_expires_at into the past so Request 2 can take over
  await db('idempotency_keys')
    .where({ owner_key: ownerKey, operation, idempotency_key: idempotencyKey })
    .update({ lock_expires_at: new Date(now.getTime() - 1_000) });

  const takeoverAcquire = await idempotencyModel.acquire({
    ownerKey,
    operation,
    idempotencyKey,
    requestHash,
    lockToken: lockToken2,
    lockExpiresAt: new Date(now.getTime() + 60_000),
    expiresAt,
    now,
  });
  assert.equal(takeoverAcquire.outcome, 'acquired');
  assert.equal(takeoverAcquire.record.lock_token, lockToken2);
  assert.notEqual(takeoverAcquire.record.lock_token, lockToken1);

  // 4. Stale Request 1 cannot record, saveResult, or release Request 2's lock
  await assert.rejects(
    () =>
      db.transaction((trx) =>
        idempotencyModel.recordInTransaction(trx, {
          ownerKey,
          operation,
          idempotencyKey,
          lockToken: lockToken1,
          status: 201,
          body: { data: { bookingId: 'stale-booking' } },
          headers: { Location: '/api/v1/bookings/stale-booking' },
        }),
      ),
    (err) => err instanceof AppError && err.statusCode === 409 && err.code === 'REQUEST_IN_PROGRESS',
  );

  const staleSaveBefore = await idempotencyModel.saveResult({
    ownerKey,
    operation,
    idempotencyKey,
    lockToken: lockToken1,
    status: 201,
    body: { data: { bookingId: 'stale-booking' } },
  });
  assert.equal(staleSaveBefore, false);

  const staleRelease = await idempotencyModel.releaseProcessing({
    ownerKey,
    operation,
    idempotencyKey,
    lockToken: lockToken1,
  });
  assert.equal(staleRelease, 0);

  const afterStaleAttempts = await db('idempotency_keys')
    .where({ owner_key: ownerKey, operation, idempotency_key: idempotencyKey })
    .first();
  assert.equal(afterStaleAttempts.status, 'processing');
  assert.equal(afterStaleAttempts.lock_token, lockToken2);

  // 5. Request 2 commits 201, stale owner still cannot overwrite, replay returns Request 2's 201
  const winnerBody = { data: { bookingId: 'winner-booking', paymentUrl: null } };
  const winnerHeaders = { Location: '/api/v1/bookings/winner-booking' };
  const recorded = await db.transaction((trx) =>
    idempotencyModel.recordInTransaction(trx, {
      ownerKey,
      operation,
      idempotencyKey,
      lockToken: lockToken2,
      status: 201,
      body: winnerBody,
      headers: winnerHeaders,
    }),
  );
  assert.equal(recorded.status, 'completed');
  assert.equal(recorded.response_status, 201);

  const staleSaveAfter = await idempotencyModel.saveResult({
    ownerKey,
    operation,
    idempotencyKey,
    lockToken: lockToken1,
    status: 201,
    body: { data: { bookingId: 'stale-booking' } },
  });
  assert.equal(staleSaveAfter, false);

  const replay = await idempotencyModel.acquire({
    ownerKey,
    operation,
    idempotencyKey,
    requestHash,
    lockToken: randomUUID(),
    lockExpiresAt,
    expiresAt,
    now,
  });
  assert.equal(replay.outcome, 'replay');
  assert.equal(replay.record.response_status, 201);
  assert.deepEqual(replay.record.response_body, winnerBody);
  assert.deepEqual(replay.record.response_headers, winnerHeaders);
});

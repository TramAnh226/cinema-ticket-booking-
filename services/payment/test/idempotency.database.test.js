import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPaymentModel } from '../src/models/payment.model.js';
import { createPaymentService } from '../src/services/payment.service.js';

const connection = process.env.PAYMENT_TEST_DATABASE_URL;
describe.skipIf(!connection)('payment crash recovery in PostgreSQL', () => {
  let admin, db, model, service;
  const schema = 'payment_recovery_' + randomUUID().replaceAll('-', '');
  const input = { bookingRef: randomUUID(), bookingCode: 'DEMO0001', amount: 80000,
    currency: 'VND', returnUrl: 'http://localhost:5173/lookup' };
  beforeAll(async () => {
    if (!new URL(connection).pathname.endsWith('_test')) throw new Error('Use a dedicated _test database');
    admin = knex({ client: 'pg', connection });
    await admin.raw('CREATE SCHEMA ??', [schema]);
    db = knex({ client: 'pg', connection, searchPath: [schema, 'public'], migrations: {
      directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)), schemaName: schema,
    } });
    await db.migrate.latest();
    model = createPaymentModel(db);
    service = createPaymentService({ paymentModel: model });
  });
  beforeEach(async () => {
    await db('payment_idempotency_keys').del();
    await db('payment_transactions').del();
  });
  afterAll(async () => {
    await db?.destroy();
    if (admin) {
      try { await admin.raw('DROP SCHEMA ?? CASCADE', [schema]); } finally { await admin.destroy(); }
    }
  });
  it.each(['claimIdempotencyKey', 'createTransaction', 'completeIdempotencyKey'])(
    'rolls back a crash after %s and allows a clean retry', async method => {
      const key = randomUUID();
      const failing = createPaymentService({ paymentModel: {
        ...model,
        withIdempotencyTransaction: (id, work) => model.withIdempotencyTransaction(id, tx => work({
          ...tx, [method]: async (...args) => { await tx[method](...args); throw new Error('simulated crash'); },
        })),
      } });
      await expect(failing.createSession(input, { headerIdempotencyKey: key })).rejects.toThrow('simulated crash');
      expect(await db('payment_idempotency_keys')).toHaveLength(0);
      expect(await db('payment_transactions')).toHaveLength(0);
      const response = await service.createSession(input, { headerIdempotencyKey: key });
      expect(await service.createSession(input, { headerIdempotencyKey: key })).toEqual(response);
      expect(await db('payment_transactions')).toHaveLength(1);
    },
  );
  it('rejects concurrent work, then replays the committed session', async () => {
    const key = randomUUID();
    let entered, release;
    const ready = new Promise(resolve => { entered = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const slow = createPaymentService({ paymentModel: { ...model,
      withIdempotencyTransaction: (id, work) => model.withIdempotencyTransaction(id, async tx => {
        entered(); await gate; return work(tx);
      }),
    } });
    const first = slow.createSession(input, { headerIdempotencyKey: key });
    await ready;
    try {
      await expect(service.createSession(input, { headerIdempotencyKey: key }))
        .rejects.toMatchObject({ code: 'REQUEST_IN_PROGRESS' });
    } finally { release(); }
    const result = await first;
    expect(await service.createSession(input, { headerIdempotencyKey: key })).toEqual(result);
    expect(await db('payment_transactions')).toHaveLength(1);
  });
  it.each([true, false])('recovers an expired legacy lease (session exists: %s)', async hasSession => {
    const key = randomUUID();
    const original = await service.createSession(input, { headerIdempotencyKey: key });
    await db('payment_idempotency_keys').where({ idempotency_key: key }).update({
      status: 'processing', response_body: null, response_status: null,
      lock_expires_at: db.raw("CURRENT_TIMESTAMP - INTERVAL '1 minute'"),
      expires_at: db.raw("CURRENT_TIMESTAMP - INTERVAL '1 minute'"),
    });
    if (!hasSession) await db('payment_transactions').del();
    await expect(service.createSession({ ...input, amount: 1 }, { headerIdempotencyKey: key }))
      .rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    const result = await service.createSession(input, { headerIdempotencyKey: key });
    if (hasSession) expect(result).toEqual(original);
    expect(await service.createSession(input, { headerIdempotencyKey: key })).toEqual(result);
    expect(await db('payment_transactions')).toHaveLength(1);
  });
  it('does not take over an unexpired legacy lease', async () => {
    const key = randomUUID();
    await service.createSession(input, { headerIdempotencyKey: key });
    await db('payment_idempotency_keys').where({ idempotency_key: key }).update({ status: 'processing',
      lock_expires_at: db.raw("CURRENT_TIMESTAMP + INTERVAL '1 minute'") });
    await expect(service.createSession(input, { headerIdempotencyKey: key }))
      .rejects.toMatchObject({ code: 'REQUEST_IN_PROGRESS' });
  });
});

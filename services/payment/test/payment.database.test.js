import crypto from 'node:crypto';
import knex from 'knex';
import { expect, it } from 'vitest';
import { createPaymentModel } from '../src/models/payment.model.js';

const databaseTest = process.env.PAYMENT_TEST_DATABASE_URL ? it : it.skip;

databaseTest('only one concurrent status update wins in PostgreSQL', async () => {
  const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL;
  const schema = `payment_race_${crypto.randomUUID().replaceAll('-', '')}`;
  const admin = knex({ client: 'pg', connection: databaseUrl });
  let db;
  let schemaCreated = false;

  try {
    await admin.raw('CREATE SCHEMA ??', [schema]);
    schemaCreated = true;
    db = knex({
      client: 'pg',
      connection: databaseUrl,
      searchPath: [schema],
      pool: { min: 0, max: 5 },
    });

    await db.schema.createTable('payment_transactions', (table) => {
      table.uuid('id').primary();
      table.uuid('session_id').notNullable().unique();
      table.string('status').notNullable();
      table.timestamp('paid_at', { useTz: true }).nullable();
      table.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(db.fn.now());
    });

    const sessionId = crypto.randomUUID();
    await db('payment_transactions').insert({
      id: crypto.randomUUID(),
      session_id: sessionId,
      status: 'pending',
    });
    const model = createPaymentModel(db);

    const outcomes = await Promise.all([
      model.updateTransactionStatus(sessionId, { status: 'paid', paidAt: new Date() }),
      model.updateTransactionStatus(sessionId, { status: 'failed' }),
    ]);

    expect(outcomes.filter(Boolean)).toHaveLength(1);
    const stored = await db('payment_transactions').where({ session_id: sessionId }).first();
    expect(['paid', 'failed']).toContain(stored.status);
  } finally {
    if (db) await db.destroy();
    if (schemaCreated) await admin.raw('DROP SCHEMA ?? CASCADE', [schema]);
    await admin.destroy();
  }
});

databaseTest('only one concurrent request claims a payment idempotency key in PostgreSQL', async () => {
  const databaseUrl = process.env.PAYMENT_TEST_DATABASE_URL;
  const schema = `payment_idempotency_${crypto.randomUUID().replaceAll('-', '')}`;
  const admin = knex({ client: 'pg', connection: databaseUrl });
  let db;
  let schemaCreated = false;

  try {
    await admin.raw('CREATE SCHEMA ??', [schema]);
    schemaCreated = true;
    db = knex({ client: 'pg', connection: databaseUrl, searchPath: [schema], pool: { min: 0, max: 5 } });
    await db.schema.createTable('payment_idempotency_keys', (table) => {
      table.string('idempotency_key', 128).primary();
      table.string('payload_hash', 64).notNullable();
      table.string('status', 20).notNullable();
      table.integer('response_status').nullable();
      table.jsonb('response_body').nullable();
      table.timestamp('expires_at', { useTz: true }).notNullable();
      table.timestamp('lock_expires_at', { useTz: true }).nullable();
      table.timestamps(true, true);
    });

    const model = createPaymentModel(db);
    const input = {
      idempotencyKey: crypto.randomUUID(),
      payloadHash: 'a'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000),
    };
    const claims = await Promise.all([
      model.claimIdempotencyKey(input),
      model.claimIdempotencyKey(input),
    ]);

    expect(claims.filter((result) => result.claimed)).toHaveLength(1);
    expect(claims.filter((result) => !result.claimed)).toHaveLength(1);
    expect(await db('payment_idempotency_keys').where({ idempotency_key: input.idempotencyKey })).toHaveLength(1);
  } finally {
    if (db) await db.destroy();
    if (schemaCreated) await admin.raw('DROP SCHEMA ?? CASCADE', [schema]);
    await admin.destroy();
  }
});

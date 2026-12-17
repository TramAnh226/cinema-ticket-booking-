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

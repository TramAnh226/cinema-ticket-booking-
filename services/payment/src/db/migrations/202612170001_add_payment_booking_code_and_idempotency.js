export async function up(knex) {
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.dropUnique(['idempotency_key'], 'payment_transactions_idempotency_key_unique');
  });

  await knex.schema.alterTable('payment_transactions', (table) => {
    table.string('booking_code', 16).nullable();
  });

  await knex.schema.createTable('payment_idempotency_keys', (table) => {
    table.string('idempotency_key', 128).primary();
    table.string('payload_hash', 64).notNullable();
    table.string('status', 20).notNullable().defaultTo('processing');
    table.integer('response_status').nullable();
    table.jsonb('response_body').nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamps(true, true);

    table.index(['expires_at'], 'idx_payment_idempotency_expires_at');
  });

  await knex.schema.raw(
    "ALTER TABLE payment_idempotency_keys ADD CONSTRAINT chk_payment_idempotency_status CHECK (status IN ('processing', 'completed'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('payment_idempotency_keys');
  await knex.schema.alterTable('payment_transactions', (table) => {
    table.dropColumn('booking_code');
    table.unique(['idempotency_key'], 'payment_transactions_idempotency_key_unique');
  });
}

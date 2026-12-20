export async function up(knex) {
  await knex.schema.createTable('payment_transactions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('session_id').notNullable().unique();
    table.string('booking_ref', 64).notNullable();
    table.integer('amount').notNullable();
    table.string('currency', 10).notNullable().defaultTo('VND');
    table.string('description', 255).nullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.string('idempotency_key', 128).nullable().unique();
    table.text('return_url').nullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('paid_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['booking_ref'], 'idx_payment_transactions_booking_ref');
    table.index(['status'], 'idx_payment_transactions_status');
    table.index(['expires_at'], 'idx_payment_transactions_expires_at');
  });

  await knex.schema.raw(
    "ALTER TABLE payment_transactions ADD CONSTRAINT chk_payment_transactions_status CHECK (status IN ('pending', 'paid', 'failed', 'expired'))",
  );
  await knex.schema.raw(
    'ALTER TABLE payment_transactions ADD CONSTRAINT chk_payment_transactions_amount CHECK (amount >= 0)',
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('payment_transactions');
}

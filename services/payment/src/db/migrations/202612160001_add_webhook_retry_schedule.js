export async function up(knex) {
  await knex.schema.alterTable('webhook_deliveries', (table) => {
    table.timestamp('next_attempt_at', { useTz: true }).nullable();
  });

  await knex.schema.raw(
    'ALTER TABLE webhook_deliveries DROP CONSTRAINT chk_webhook_deliveries_status',
  );
  await knex.schema.raw(
    "ALTER TABLE webhook_deliveries ADD CONSTRAINT chk_webhook_deliveries_status CHECK (delivery_status IN ('pending', 'sending', 'delivered', 'failed'))",
  );
  await knex('webhook_deliveries')
    .where({ delivery_status: 'failed' })
    .where('attempts', '<', 6)
    .update({ delivery_status: 'pending', next_attempt_at: knex.fn.now() });
  await knex('webhook_deliveries')
    .where({ delivery_status: 'pending' })
    .whereNull('next_attempt_at')
    .update({ next_attempt_at: knex.fn.now() });

  await knex.schema.alterTable('webhook_deliveries', (table) => {
    table.index(['delivery_status', 'next_attempt_at'], 'idx_webhook_deliveries_retry');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('webhook_deliveries', (table) => {
    table.dropIndex(['delivery_status', 'next_attempt_at'], 'idx_webhook_deliveries_retry');
  });
  await knex('webhook_deliveries')
    .where({ delivery_status: 'sending' })
    .update({ delivery_status: 'pending' });
  await knex.schema.raw(
    'ALTER TABLE webhook_deliveries DROP CONSTRAINT chk_webhook_deliveries_status',
  );
  await knex.schema.raw(
    "ALTER TABLE webhook_deliveries ADD CONSTRAINT chk_webhook_deliveries_status CHECK (delivery_status IN ('pending', 'delivered', 'failed'))",
  );
  await knex.schema.alterTable('webhook_deliveries', (table) => {
    table.dropColumn('next_attempt_at');
  });
}

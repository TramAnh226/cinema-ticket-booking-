export async function up(knex) {
  await knex.schema.createTable('webhook_deliveries', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table
      .uuid('transaction_id')
      .notNullable()
      .references('id')
      .inTable('payment_transactions')
      .onDelete('CASCADE');
    table.uuid('event_id').notNullable().unique();
    table.string('event_type', 50).notNullable();
    table.text('target_url').notNullable();
    table.string('request_id', 100).nullable();
    table.jsonb('payload').notNullable();
    table.string('signature', 128).notNullable();
    table.string('delivery_status', 20).notNullable().defaultTo('pending');
    table.integer('http_status').nullable();
    table.integer('attempts').notNullable().defaultTo(0);
    table.text('last_error').nullable();
    table.timestamp('delivered_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['transaction_id'], 'idx_webhook_deliveries_transaction_id');
    table.index(['delivery_status'], 'idx_webhook_deliveries_status');
  });

  await knex.schema.raw(
    "ALTER TABLE webhook_deliveries ADD CONSTRAINT chk_webhook_deliveries_status CHECK (delivery_status IN ('pending', 'delivered', 'failed'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('webhook_deliveries');
}

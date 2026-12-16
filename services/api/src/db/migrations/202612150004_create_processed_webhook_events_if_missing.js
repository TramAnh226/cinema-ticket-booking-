export async function up(knex) {
  const exists = await knex.schema.hasTable('processed_webhook_events');
  if (!exists) {
    await knex.schema.createTable('processed_webhook_events', (table) => {
      table.string('event_id', 128).primary();
      table.timestamp('processed_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    });
  }
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('processed_webhook_events');
}

export async function up(knex) {
  await knex.schema.createTable('processed_webhook_events', (table) => {
    // ID cua event tu Payment service
    table.string('event_id', 128).primary();

    // Thoi diem event duoc xu ly thanh cong
    table.timestamp('processed_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('processed_webhook_events');
}

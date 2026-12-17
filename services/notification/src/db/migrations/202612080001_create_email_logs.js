export async function up(knex) {
  await knex.schema.createTable('email_logs', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('recipient', 255).notNullable();
    table.string('template_type', 50).notNullable();
    table.string('status', 20).notNullable().defaultTo('pending');
    table.string('request_id', 100).nullable();
    table.text('error_message').nullable();
    table.timestamp('sent_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['recipient'], 'idx_email_logs_recipient');
    table.index(['template_type'], 'idx_email_logs_template_type');
    table.index(['status'], 'idx_email_logs_status');
  });

  await knex.schema.raw(
    "ALTER TABLE email_logs ADD CONSTRAINT chk_email_logs_status CHECK (status IN ('pending', 'sent', 'failed'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('email_logs');
}

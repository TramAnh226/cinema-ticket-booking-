export async function up(knex) {
  await knex.schema.alterTable('email_logs', (table) => {
    table.uuid('idempotency_key').nullable();
    table.string('payload_hash', 64).nullable();
    table.timestamp('idempotency_expires_at', { useTz: true }).nullable();
    table.unique(['idempotency_key'], 'uq_email_logs_idempotency_key');
  });
}

export async function down(knex) {
  await knex.schema.alterTable('email_logs', (table) => {
    table.dropUnique(['idempotency_key'], 'uq_email_logs_idempotency_key');
    table.dropColumn('idempotency_expires_at');
    table.dropColumn('payload_hash');
    table.dropColumn('idempotency_key');
  });
}

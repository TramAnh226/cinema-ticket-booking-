export async function up(knex) {
  await knex.schema.alterTable('payment_idempotency_keys', table => {
    table.timestamp('lock_expires_at', { useTz: true }).nullable();
  });
  await knex('payment_idempotency_keys').where({ status: 'processing' })
    .update({ lock_expires_at: knex.raw("updated_at + INTERVAL '60 seconds'") });
}

export async function down(knex) {
  await knex.schema.alterTable('payment_idempotency_keys', table => table.dropColumn('lock_expires_at'));
}

export async function up(knex) {
  await knex.schema.alterTable('email_logs', table => {
    table.uuid('lock_token').nullable();
    table.timestamp('lock_expires_at', { useTz: true }).nullable();
  });
  await knex.raw('ALTER TABLE email_logs DROP CONSTRAINT chk_email_logs_status');
  await knex.raw("ALTER TABLE email_logs ADD CONSTRAINT chk_email_logs_status CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'uncertain'))");
  // Old failed rows can also mean SMTP succeeded but saving the receipt failed.
  await knex('email_logs').whereIn('status', ['pending', 'failed']).update({ status: 'uncertain' });
}

export async function down(knex) {
  const unresolved = await knex('email_logs').whereIn('status', ['sending', 'uncertain']).first();
  if (unresolved) throw new Error('Reconcile unresolved email deliveries before rolling back');
  await knex.raw('ALTER TABLE email_logs DROP CONSTRAINT chk_email_logs_status');
  await knex.raw("ALTER TABLE email_logs ADD CONSTRAINT chk_email_logs_status CHECK (status IN ('pending', 'sent', 'failed'))");
  await knex.schema.alterTable('email_logs', table => {
    table.dropColumn('lock_token');
    table.dropColumn('lock_expires_at');
  });
}

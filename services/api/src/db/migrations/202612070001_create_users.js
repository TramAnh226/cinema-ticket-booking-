export async function up(knex) {
  await knex.schema.createTable('users', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('full_name', 100).notNullable();
    table.string('email', 255).notNullable().unique();
    table.string('phone', 20).nullable();
    table.string('password_hash', 255).notNullable();
    table.string('role', 20).notNullable().defaultTo('customer');
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('email_verified_at', { useTz: true }).nullable();
    table.string('email_verify_token_hash', 128).nullable();
    table.timestamp('email_verify_expires_at', { useTz: true }).nullable();
    table.timestamps(true, true);

    table.index(['email_verify_token_hash'], 'idx_users_email_verify_token_hash');
  });

  await knex.schema.raw(
    "ALTER TABLE users ADD CONSTRAINT chk_users_role CHECK (role IN ('customer', 'staff', 'manager', 'admin'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('users');
}

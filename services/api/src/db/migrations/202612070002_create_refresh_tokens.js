export async function up(knex) {
  await knex.schema.createTable('refresh_tokens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.string('token_hash', 128).notNullable().unique();
    table.uuid('family_id').notNullable();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('revoked_at', { useTz: true }).nullable();
    table.uuid('replaced_by').nullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['user_id'], 'idx_refresh_tokens_user_id');
    table.index(['family_id'], 'idx_refresh_tokens_family_id');
    table.index(['expires_at'], 'idx_refresh_tokens_expires_at');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('refresh_tokens');
}

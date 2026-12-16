export async function up(knex) {
  await knex.schema.createTable('guest_sessions', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('token_hash', 128).notNullable().unique();
    table.timestamp('expires_at', { useTz: true }).notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.index(['expires_at'], 'idx_guest_sessions_expires_at');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('guest_sessions');
}

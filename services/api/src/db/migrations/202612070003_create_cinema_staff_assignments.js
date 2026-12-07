export async function up(knex) {
  await knex.schema.createTable('cinema_staff_assignments', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('user_id').notNullable().references('id').inTable('users').onDelete('CASCADE');
    table.uuid('cinema_id').notNullable();
    table.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());

    table.unique(['user_id', 'cinema_id'], { indexName: 'uq_cinema_staff_user_cinema' });
    table.index(['cinema_id'], 'idx_cinema_staff_cinema_id');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('cinema_staff_assignments');
}

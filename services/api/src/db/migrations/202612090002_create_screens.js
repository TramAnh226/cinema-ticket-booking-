export async function up(knex) {
  await knex.schema.createTable('screens', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('cinema_id').notNullable().references('id').inTable('cinemas').onDelete('RESTRICT');
    table.string('name', 80).notNullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.unique(['cinema_id', 'name'], { indexName: 'uq_screens_cinema_name' });
    table.index(['cinema_id'], 'idx_screens_cinema_id');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('screens');
}

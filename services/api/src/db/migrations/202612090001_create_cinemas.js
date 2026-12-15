export async function up(knex) {
  await knex.schema.createTable('cinemas', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 120).notNullable();
    table.string('slug', 140).notNullable();
    table.string('address', 255).notNullable();
    table.string('city', 80).notNullable();
    table.string('phone', 20).nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.unique(['slug'], { indexName: 'uq_cinemas_slug' });
    table.index(['city'], 'idx_cinemas_city');
    table.index(['is_active'], 'idx_cinemas_is_active');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('cinemas');
}

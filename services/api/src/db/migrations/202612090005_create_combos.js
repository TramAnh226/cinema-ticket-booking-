export async function up(knex) {
  await knex.schema.createTable('combos', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 120).notNullable();
    table.string('slug', 140).notNullable();
    table.text('description').nullable();
    table.decimal('price', 12, 2).notNullable();
    table.text('image_url').nullable();
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.unique(['slug'], { indexName: 'uq_combos_slug' });
    table.index(['is_active'], 'idx_combos_is_active');
  });

  await knex.schema.raw('ALTER TABLE combos ADD CONSTRAINT chk_combos_price CHECK (price >= 0)');
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('combos');
}

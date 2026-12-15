export async function up(knex) {
  await knex.schema.createTable('seats', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.uuid('screen_id').notNullable().references('id').inTable('screens').onDelete('CASCADE');
    table.string('row_label', 8).notNullable();
    table.integer('col_number').notNullable();
    table.string('seat_type', 16).notNullable().defaultTo('normal');
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamps(true, true);

    table.unique(['screen_id', 'row_label', 'col_number'], { indexName: 'uq_seats_screen_row_col' });
    table.index(['screen_id'], 'idx_seats_screen_id');
  });

  await knex.schema.raw(
    'ALTER TABLE seats ADD CONSTRAINT chk_seats_col_number CHECK (col_number > 0)',
  );
  await knex.schema.raw(
    "ALTER TABLE seats ADD CONSTRAINT chk_seats_seat_type CHECK (seat_type IN ('normal', 'vip', 'couple'))",
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('seats');
}

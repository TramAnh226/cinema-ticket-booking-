export async function up(knex) {
  await knex.schema.createTable('showtimes', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));

    table.uuid('movie_id')
      .notNullable()
      .references('id')
      .inTable('movies')
      .onDelete('RESTRICT');

    table.uuid('screen_id')
      .notNullable()
      .references('id')
      .inTable('screens')
      .onDelete('RESTRICT');

    table.string('format', 16).notNullable();

    table.timestamp('starts_at', { useTz: true }).notNullable();
    table.timestamp('ends_at', { useTz: true }).notNullable();

    table.string('status', 20).notNullable().defaultTo('scheduled');

    table.timestamps(true, true);

    table.index(['movie_id', 'starts_at'], 'idx_showtimes_movie_start');
    table.index(['screen_id', 'starts_at'], 'idx_showtimes_screen_start');
    table.index(['status', 'starts_at'], 'idx_showtimes_status_start');
  });

  await knex.schema.raw(`
    ALTER TABLE showtimes
    ADD CONSTRAINT chk_showtimes_format
    CHECK (format IN ('2D', '3D', 'IMAX'))
  `);

  await knex.schema.raw(`
    ALTER TABLE showtimes
    ADD CONSTRAINT chk_showtimes_status
    CHECK (status IN ('scheduled', 'on_sale', 'started', 'completed'))
  `);

  await knex.schema.raw(`
    ALTER TABLE showtimes
    ADD CONSTRAINT chk_showtimes_time
    CHECK (ends_at > starts_at)
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('showtimes');
}


export async function up(knex) {
  await knex.schema.createTable('seat_holds', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));

    table.uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('CASCADE');

    table.uuid('seat_id')
      .notNullable()
      .references('id')
      .inTable('seats')
      .onDelete('RESTRICT');

    table.string('hold_token_hash', 128).notNullable().unique();

    table.timestamp('expires_at', { useTz: true }).notNullable();

    table.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());

    table.unique(
      ['showtime_id', 'seat_id'],
      { indexName: 'uq_seat_holds_showtime_seat' },
    );

    table.index(['expires_at'], 'idx_seat_holds_expires_at');
    table.index(['showtime_id', 'expires_at'], 'idx_seat_holds_showtime_expiry');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('seat_holds');
}

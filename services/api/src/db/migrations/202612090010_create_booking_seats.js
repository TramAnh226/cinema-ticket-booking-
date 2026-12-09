export async function up(knex) {
  await knex.schema.createTable('booking_seats', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));

    table.uuid('booking_id')
      .notNullable()
      .references('id')
      .inTable('bookings')
      .onDelete('CASCADE');

    table.uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('RESTRICT');

    table.uuid('seat_id')
      .notNullable()
      .references('id')
      .inTable('seats')
      .onDelete('RESTRICT');

    // Luu gia ghe tai thoi diem dat ve
    table.bigInteger('seat_price').notNullable();

    table.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());

    // Mot ghe trong mot suat chieu chi co mot booking_seats
    table.unique(
      ['showtime_id', 'seat_id'],
      { indexName: 'uq_booking_seats_showtime_seat' },
    );

    // Tranh mot booking dat trung mot ghe
    table.unique(
      ['booking_id', 'seat_id'],
      { indexName: 'uq_booking_seats_booking_seat' },
    );

    table.index(['booking_id'], 'idx_booking_seats_booking');
  });

  await knex.schema.raw(`
    ALTER TABLE booking_seats
    ADD CONSTRAINT chk_booking_seats_price
    CHECK (seat_price >= 0)
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('booking_seats');
}

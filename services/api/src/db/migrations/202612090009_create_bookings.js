export async function up(knex) {
  await knex.schema.createTable('bookings', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));

    table.string('booking_code', 32).notNullable().unique();

    table.uuid('user_id')
      .nullable()
      .references('id')
      .inTable('users')
      .onDelete('RESTRICT');

    table.uuid('showtime_id')
      .notNullable()
      .references('id')
      .inTable('showtimes')
      .onDelete('RESTRICT');

    table.string('guest_name', 100).nullable();
    table.string('guest_email', 255).nullable();
    table.string('guest_phone', 20).nullable();

    table.string('status', 24).notNullable().defaultTo('pending_payment');

    table.bigInteger('total_amount').notNullable().defaultTo(0);

    table.timestamps(true, true);

    table.index(['user_id', 'created_at'], 'idx_bookings_user_created');
    table.index(['showtime_id'], 'idx_bookings_showtime');
    table.index(['status', 'created_at'], 'idx_bookings_status_created');
  });

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_customer_or_guest
    CHECK (
      user_id IS NOT NULL
      OR (guest_name IS NOT NULL AND guest_email IS NOT NULL)
    )
  `);

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_status
    CHECK (
      status IN (
        'pending_payment',
        'confirmed',
        'cancelled',
        'expired',
        'refunded'
      )
    )
  `);

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_total_amount
    CHECK (total_amount >= 0)
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('bookings');
}

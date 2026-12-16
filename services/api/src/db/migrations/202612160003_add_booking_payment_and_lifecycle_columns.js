export async function up(knex) {
  await knex.schema.alterTable('bookings', (table) => {
    table.bigInteger('seat_subtotal').notNullable().defaultTo(0);
    table.bigInteger('combo_subtotal').notNullable().defaultTo(0);
    table.integer('payment_attempt_count').notNullable().defaultTo(0);
    table.uuid('payment_session_id').nullable();
    table.string('payment_session_status', 20).nullable();
    table.text('payment_url').nullable();
    table.timestamp('payment_expires_at', { useTz: true }).nullable();
    table.timestamp('expires_at', { useTz: true }).nullable();
    table.timestamp('cancelled_at', { useTz: true }).nullable();
    table.timestamp('checked_in_at', { useTz: true }).nullable();

    table.index(['status', 'expires_at'], 'idx_bookings_status_expires_at');
  });

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_seat_subtotal CHECK (seat_subtotal >= 0),
    ADD CONSTRAINT chk_bookings_combo_subtotal CHECK (combo_subtotal >= 0),
    ADD CONSTRAINT chk_bookings_payment_attempt_count CHECK (payment_attempt_count >= 0),
    ADD CONSTRAINT chk_bookings_payment_session_status
      CHECK (
        payment_session_status IS NULL
        OR payment_session_status IN ('pending', 'succeeded', 'failed', 'expired')
      )
  `);
}

export async function down(knex) {
  await knex.schema.raw(`
    ALTER TABLE bookings
    DROP CONSTRAINT IF EXISTS chk_bookings_seat_subtotal,
    DROP CONSTRAINT IF EXISTS chk_bookings_combo_subtotal,
    DROP CONSTRAINT IF EXISTS chk_bookings_payment_attempt_count,
    DROP CONSTRAINT IF EXISTS chk_bookings_payment_session_status
  `);

  await knex.schema.alterTable('bookings', (table) => {
    table.dropIndex(['status', 'expires_at'], 'idx_bookings_status_expires_at');
    table.dropColumn('checked_in_at');
    table.dropColumn('cancelled_at');
    table.dropColumn('expires_at');
    table.dropColumn('payment_expires_at');
    table.dropColumn('payment_url');
    table.dropColumn('payment_session_status');
    table.dropColumn('payment_session_id');
    table.dropColumn('payment_attempt_count');
    table.dropColumn('combo_subtotal');
    table.dropColumn('seat_subtotal');
  });
}


export async function up(knex) {
  // Refuse unsafe migration when existing data violates V22.
  const missingHold = await knex('bookings')
    .whereNull('hold_id')
    .first();

  if (missingHold) {
    throw new Error(
      'Cannot require bookings.hold_id: existing bookings without hold_id exist.',
    );
  }

  const refundedBooking = await knex('bookings')
    .where('status', 'refunded')
    .first();

  if (refundedBooking) {
    throw new Error(
      'Cannot remove refunded status: existing refunded bookings need explicit resolution.',
    );
  }

  const incompleteGuest = await knex('bookings')
    .whereNull('user_id')
    .andWhere((query) => {
      query
        .whereNull('guest_name')
        .orWhereNull('guest_email')
        .orWhereNull('guest_phone');
    })
    .first();

  if (incompleteGuest) {
    throw new Error(
      'Cannot enforce guest contact requirements: incomplete guest booking data exists.',
    );
  }

  await knex.schema.raw(`
    ALTER TABLE bookings
    DROP CONSTRAINT chk_bookings_status,
    DROP CONSTRAINT chk_bookings_customer_or_guest
  `);

  await knex.schema.alterTable('bookings', (table) => {
    table.uuid('hold_id').notNullable().alter();
  });

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_status
    CHECK (
      status IN (
        'pending_payment',
        'confirmed',
        'checked_in',
        'cancelled',
        'expired'
      )
    )
  `);

  await knex.schema.raw(`
    ALTER TABLE bookings
    ADD CONSTRAINT chk_bookings_customer_or_guest
    CHECK (
      user_id IS NOT NULL
      OR (
        guest_name IS NOT NULL
        AND guest_email IS NOT NULL
        AND guest_phone IS NOT NULL
      )
    )
  `);
}

export async function down(knex) {
  const checkedInBooking = await knex('bookings')
    .where('status', 'checked_in')
    .first();

  if (checkedInBooking) {
    throw new Error(
      'Cannot rollback booking status constraint while checked_in bookings exist.',
    );
  }

  await knex.schema.raw(`
    ALTER TABLE bookings
    DROP CONSTRAINT chk_bookings_status,
    DROP CONSTRAINT chk_bookings_customer_or_guest
  `);

  await knex.schema.alterTable('bookings', (table) => {
    table.uuid('hold_id').nullable().alter();
  });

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
    ADD CONSTRAINT chk_bookings_customer_or_guest
    CHECK (
      user_id IS NOT NULL
      OR (
        guest_name IS NOT NULL
        AND guest_email IS NOT NULL
      )
    )
  `);
}

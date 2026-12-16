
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
    DROP CONSTRAINT IF EXISTS chk_bookings_customer_or_guest
  `);

  await knex.schema.alterTable('bookings', (table) => {
    table.uuid('hold_id').notNullable().alter();
  });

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
  await knex.schema.raw(`
    ALTER TABLE bookings
    DROP CONSTRAINT IF EXISTS chk_bookings_customer_or_guest
  `);

  await knex.schema.alterTable('bookings', (table) => {
    table.uuid('hold_id').nullable().alter();
  });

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

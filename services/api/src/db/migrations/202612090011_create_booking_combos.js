export async function up(knex) {
  await knex.schema.createTable('booking_combos', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));

    table.uuid('booking_id')
      .notNullable()
      .references('id')
      .inTable('bookings')
      .onDelete('CASCADE');

    table.uuid('combo_id')
      .notNullable()
      .references('id')
      .inTable('combos')
      .onDelete('RESTRICT');

    table.integer('quantity').notNullable();

    // Gia mot combo tai thoi diem mua
    table.decimal('unit_price', 12, 2).notNullable();

    table.timestamp('created_at', { useTz: true })
      .notNullable()
      .defaultTo(knex.fn.now());

    // Moi combo chi co mot dong trong mot booking
    table.unique(
      ['booking_id', 'combo_id'],
      { indexName: 'uq_booking_combos_booking_combo' },
    );

    table.index(['booking_id'], 'idx_booking_combos_booking');
  });

  await knex.schema.raw(`
    ALTER TABLE booking_combos
    ADD CONSTRAINT chk_booking_combos_quantity
    CHECK (quantity > 0)
  `);

  await knex.schema.raw(`
    ALTER TABLE booking_combos
    ADD CONSTRAINT chk_booking_combos_unit_price
    CHECK (unit_price >= 0)
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('booking_combos');
}

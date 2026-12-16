export async function up(knex) {
  await knex.schema.createTable('pricing_rules', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('format', 16).notNullable();
    table.string('day_type', 16).notNullable();
    table.decimal('base_price', 12, 2).notNullable();
    table.decimal('format_surcharge', 12, 2).notNullable().defaultTo(0);
    table.decimal('vip_multiplier', 4, 2).notNullable().defaultTo(1.25);
    table.decimal('couple_multiplier', 4, 2).notNullable().defaultTo(2.1);
    table.timestamps(true, true);

    table.unique(['format', 'day_type'], { indexName: 'uq_pricing_rules_format_day_type' });
  });

  await knex.schema.raw(
    "ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_format CHECK (format IN ('2D', '3D', 'IMAX'))",
  );
  await knex.schema.raw(
    "ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_day_type CHECK (day_type IN ('weekday', 'weekend'))",
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_base_price CHECK (base_price >= 0)',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_format_surcharge CHECK (format_surcharge >= 0)',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_vip_multiplier CHECK (vip_multiplier > 0)',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ADD CONSTRAINT chk_pricing_rules_couple_multiplier CHECK (couple_multiplier > 0)',
  );
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('pricing_rules');
}

export async function up(knex) {
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN format_surcharge DROP DEFAULT',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN base_price TYPE bigint USING ROUND(base_price)::bigint, ALTER COLUMN format_surcharge TYPE bigint USING ROUND(format_surcharge)::bigint',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN format_surcharge SET DEFAULT 0',
  );
  await knex.schema.raw(
    'ALTER TABLE combos ALTER COLUMN price TYPE bigint USING ROUND(price)::bigint',
  );
}

export async function down(knex) {
  await knex.schema.raw(
    'ALTER TABLE combos ALTER COLUMN price TYPE numeric(12,2) USING price::numeric(12,2)',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN format_surcharge DROP DEFAULT',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN base_price TYPE numeric(12,2) USING base_price::numeric(12,2), ALTER COLUMN format_surcharge TYPE numeric(12,2) USING format_surcharge::numeric(12,2)',
  );
  await knex.schema.raw(
    'ALTER TABLE pricing_rules ALTER COLUMN format_surcharge SET DEFAULT 0',
  );
}

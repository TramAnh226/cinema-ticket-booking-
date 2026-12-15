export async function up(knex) {
  await knex.schema.raw(
    'ALTER TABLE cinema_staff_assignments ADD CONSTRAINT fk_cinema_staff_assignments_cinema_id FOREIGN KEY (cinema_id) REFERENCES cinemas(id) ON DELETE RESTRICT',
  );
}

export async function down(knex) {
  await knex.schema.raw(
    'ALTER TABLE cinema_staff_assignments DROP CONSTRAINT IF EXISTS fk_cinema_staff_assignments_cinema_id',
  );
}

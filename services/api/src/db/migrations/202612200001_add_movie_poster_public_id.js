export async function up(knex) {
  await knex.schema.alterTable('movies', (table) => {
    table.text('poster_public_id').nullable();
  });
}

export async function down(knex) {
  await knex.schema.alterTable('movies', (table) => {
    table.dropColumn('poster_public_id');
  });
}

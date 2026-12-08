export async function up(knex) {
  await knex.schema.createTable('genres', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('name', 100).notNullable();
    table.string('slug', 100).notNullable().unique();
    table.timestamps(true, true);
    table.check("btrim(name) <> ''", [], 'chk_genres_name');
    table.check("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", [], 'chk_genres_slug');
  });

  await knex.schema.createTable('movies', (table) => {
    table.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    table.string('title', 255).notNullable();
    table.string('original_title', 255).nullable();
    table.string('slug', 255).notNullable().unique();
    table.text('description').nullable();
    table.integer('duration_minutes').notNullable();
    table.string('director', 255).nullable();
    table.text('cast_members').nullable();
    table.string('country', 255).nullable();
    table.string('language', 20).nullable();
    table.string('age_rating', 3).nullable();
    table.date('release_date').nullable();
    table.text('poster_url').nullable();
    table.text('trailer_url').nullable();
    table.string('status', 20).notNullable();
    table.timestamps(true, true);
    table.check("btrim(title) <> ''", [], 'chk_movies_title');
    table.check("slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", [], 'chk_movies_slug');
    table.check('duration_minutes > 0', [], 'chk_movies_duration');
    table.check("age_rating IN ('P', 'K', 'T13', 'T16', 'T18')", [], 'chk_movies_age_rating');
    table.check("status IN ('coming_soon', 'now_showing', 'ended')", [], 'chk_movies_status');
    table.check(
      "status <> 'now_showing' OR age_rating IS NOT NULL",
      [],
      'chk_movies_showing_age_rating',
    );
    table.index(['status', 'release_date', 'id'], 'idx_movies_status_release_date');
  });

  await knex.schema.createTable('movie_genres', (table) => {
    table.uuid('movie_id').notNullable().references('id').inTable('movies').onDelete('CASCADE');
    table.uuid('genre_id').notNullable().references('id').inTable('genres').onDelete('RESTRICT');
    table.primary(['movie_id', 'genre_id']);
    table.index(['genre_id', 'movie_id'], 'idx_movie_genres_genre_movie');
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('movie_genres');
  await knex.schema.dropTableIfExists('movies');
  await knex.schema.dropTableIfExists('genres');
}

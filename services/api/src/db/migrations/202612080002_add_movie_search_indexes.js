import { movieSearchExpression } from '../movie-search.js';

export async function up(knex) {
  // pg_trgm is a trusted PostgreSQL extension; install it once per database.
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public');
  await knex.raw(`CREATE INDEX idx_movies_title_search ON movies USING gin ((${movieSearchExpression('title')}) public.gin_trgm_ops)`);
  await knex.raw(`CREATE INDEX idx_movies_original_title_search ON movies USING gin ((${movieSearchExpression('original_title')}) public.gin_trgm_ops)`);
  await knex.schema.alterTable('movies', (table) => {
    table.index(['release_date', 'id'], 'idx_movies_release_date');
    table.index(['title', 'id'], 'idx_movies_title');
    table.index(['age_rating'], 'idx_movies_age_rating');
  });
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS idx_movies_original_title_search');
  await knex.raw('DROP INDEX IF EXISTS idx_movies_title_search');
  await knex.schema.alterTable('movies', (table) => {
    table.dropIndex(['release_date', 'id'], 'idx_movies_release_date');
    table.dropIndex(['title', 'id'], 'idx_movies_title');
    table.dropIndex(['age_rating'], 'idx_movies_age_rating');
  });
  // Keep pg_trgm: another module may use the same database extension.
}

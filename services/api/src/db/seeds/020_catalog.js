import { parseCatalog, readCatalog, toMovieRow } from '../fixtures/catalog.js';
import { assertDemoSeedAllowed } from '../fixtures/demo-seed-guard.js';

export async function seedCatalog(knex, input) {
  assertDemoSeedAllowed();
  // Validate the entire fixture before any writes, including all genre references.
  const catalog = parseCatalog(input);
  return knex.transaction(async (trx) => {
    await trx('genres').insert(catalog.genres).onConflict('slug').ignore();

    const genres = await trx('genres')
      .select('id', 'slug')
      .whereIn(
        'slug',
        catalog.genres.map((genre) => genre.slug),
      );
    const genreIds = new Map(genres.map((genre) => [genre.slug, genre.id]));

    const inserted = await trx('movies')
      .insert(catalog.movies.map(toMovieRow))
      .onConflict('slug')
      .ignore()
      .returning(['id', 'slug']);
    const moviesBySlug = new Map(catalog.movies.map((movie) => [movie.slug, movie]));
    const links = inserted.flatMap((movie) =>
      moviesBySlug.get(movie.slug).genres.map((genreSlug) => ({
        movie_id: movie.id,
        genre_id: genreIds.get(genreSlug),
      })),
    );
    if (links.length) await trx('movie_genres').insert(links);
    return { insertedMovies: inserted.length, insertedLinks: links.length };
  });
}

export async function seed(knex) {
  assertDemoSeedAllowed();
  await seedCatalog(knex, await readCatalog());
}

import { parseCatalog, readCatalog, toMovieRow } from '../fixtures/catalog.js';

export async function seedCatalog(knex, input) {
  // Validate the entire fixture before any writes, including all genre references.
  const catalog = parseCatalog(input);
  return knex.transaction(async (trx) => {
    await trx('genres').insert(catalog.genres).onConflict('slug').ignore();

    // RETURNING from INSERT ... DO NOTHING excludes existing rows.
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
  await seedCatalog(knex, await readCatalog());
}

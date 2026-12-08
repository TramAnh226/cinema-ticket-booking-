// Run explicitly with npm run test:catalog:db --workspace=@cinema/api.
// A random schema isolates these tests even from other suites in the test DB.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { after, before, beforeEach, test } from 'node:test';
import createKnex from 'knex';
import { readCatalog } from '../src/db/fixtures/catalog.js';
import { seedCatalog } from '../src/db/seeds/020_catalog.js';

const connection = process.env.CATALOG_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Set CATALOG_TEST_DATABASE_URL to a dedicated database ending in _test');
}
const schema = `catalog_test_${randomUUID().replaceAll('-', '')}`;
const admin = createKnex({ client: 'pg', connection, pool: { min: 0, max: 1 } });
const db = createKnex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  pool: { min: 0, max: 2 },
  migrations: {
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});
const fixture = await readCatalog();
const count = async (table) => Number((await db(table).count('* as count').first()).count);

before(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
});
after(async () => {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
});
beforeEach(async () => {
  await db('movie_genres').delete();
  await db('movies').delete();
  await db('genres').delete();
});

test('seeds 18 genres, 30 movies, 86 links and preserves IDs on rerun', async () => {
  assert.deepEqual(await seedCatalog(db, fixture), { insertedMovies: 30, insertedLinks: 86 });
  const ids = await db('movies').select('id', 'slug').orderBy('slug');
  assert.deepEqual(await seedCatalog(db, fixture), { insertedMovies: 0, insertedLinks: 0 });
  assert.deepEqual(await db('movies').select('id', 'slug').orderBy('slug'), ids);
  assert.deepEqual(
    await Promise.all(['genres', 'movies', 'movie_genres'].map(count)),
    [18, 30, 86],
  );
  const movie = await db('movies')
    .select('cast_members')
    .select(db.raw("to_char(release_date, 'YYYY-MM-DD') as release_date"))
    .where('slug', fixture.movies[0].slug)
    .first();
  assert.equal(movie.release_date, fixture.movies[0].release_date);
  assert.equal(movie.cast_members, fixture.movies[0].cast);
});

test('uses IDs of existing genres and does not overwrite admin edits or relations', async () => {
  const [existing] = await db('genres')
    .insert({ ...fixture.genres[0], name: 'Tên đã sửa' })
    .returning('*');
  await seedCatalog(db, fixture);
  assert.equal((await db('genres').where('slug', existing.slug).first()).id, existing.id);
  assert.equal((await db('genres').where('id', existing.id).first()).name, 'Tên đã sửa');
  const movie = await db('movies').first();
  await db('movies').where('id', movie.id).update({ title: 'Admin chỉnh sửa' });
  await db('movie_genres').where('movie_id', movie.id).delete();
  await db('movie_genres').insert({ movie_id: movie.id, genre_id: existing.id });
  await seedCatalog(db, fixture);
  assert.equal((await db('movies').where('id', movie.id).first()).title, 'Admin chỉnh sửa');
  assert.equal(
    Number((await db('movie_genres').where('movie_id', movie.id).count('* as n').first()).n),
    1,
  );
});

test('renamed slug can be reseeded with a new UUID without primary key collision', async () => {
  await seedCatalog(db, fixture);
  const movie = await db('movies').where('slug', fixture.movies[0].slug).first();
  await db('movies').where('id', movie.id).update({ slug: 'admin-renamed-movie' });
  assert.equal((await seedCatalog(db, fixture)).insertedMovies, 1);
  const restored = await db('movies').where('slug', fixture.movies[0].slug).first();
  assert.notEqual(restored.id, movie.id);
  assert.equal(await count('movies'), 31);
});

test('rejects invalid fixture before writes and rolls back when PostgreSQL rejects a write', async () => {
  const invalid = structuredClone(fixture);
  invalid.movies[0].genres = ['not-present'];
  await assert.rejects(seedCatalog(db, invalid));
  assert.equal(await count('genres'), 0);
  // PostgreSQL rejects NUL text although it is a nonempty JavaScript string.
  const dbFailure = structuredClone(fixture);
  dbFailure.movies[0].title = 'invalid\u0000title';
  await assert.rejects(seedCatalog(db, dbFailure));
  assert.deepEqual(await Promise.all(['genres', 'movies', 'movie_genres'].map(count)), [0, 0, 0]);
});

test('enforces unique links, foreign keys, RESTRICT and movie-only CASCADE', async () => {
  await seedCatalog(db, fixture);
  const link = await db('movie_genres').first();
  await assert.rejects(db('movie_genres').insert(link), { code: '23505' });
  await assert.rejects(db('movie_genres').insert({ ...link, movie_id: randomUUID() }), {
    code: '23503',
  });
  await assert.rejects(db('genres').where('id', link.genre_id).delete(), { code: '23503' });
  await db('movies').where('id', link.movie_id).delete();
  assert.equal(await db('movie_genres').where('movie_id', link.movie_id).first(), undefined);
  assert.equal(await count('genres'), 18);
});

test('enforces CHECK/UNIQUE constraints even without API validation', async () => {
  await seedCatalog(db, fixture);
  const movie = await db('movies').first();
  for (const change of [
    { title: ' ' },
    { slug: '' },
    { duration_minutes: 0 },
    { status: 'on_sale' },
    { age_rating: 'R' },
    { status: 'now_showing', age_rating: null },
  ]) {
    await assert.rejects(db('movies').where('id', movie.id).update(change), { code: '23514' });
  }
  const other = await db('movies').whereNot('id', movie.id).first();
  await assert.rejects(db('movies').where('id', other.id).update({ slug: movie.slug }), {
    code: '23505',
  });
});

test('catalog down/up preserves auth tables and allows seeding again', async () => {
  // Roll back just the catalog migration, not migrations owned by other modules.
  await db.migrate.down({ name: '202612080001_create_movie_catalog.js' });
  assert.equal(await db.schema.hasTable('movies'), false);
  assert.equal(await db.schema.hasTable('users'), true);
  await db.migrate.latest();
  await seedCatalog(db, fixture);
  assert.equal(await count('movies'), 30);
});

// Run explicitly with npm run test:catalog:db --workspace=@cinema/api.
// A random schema isolates these tests even from other suites in the test DB.
import '../src/openapi/extendZod.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import sharp from 'sharp';
import { movieResponseSchema } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { createCatalogModel } from '../src/models/catalog.model.js';
import { signAccessToken } from '../src/services/token.service.js';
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
// Catalog tests exercise only the migrations this module requires.
// Later showtime migrations may reference movies, so applying them here would
// make the catalog-specific down/up test fail for reasons outside this module.
const CATALOG_MIGRATION = '202612080001_create_movie_catalog.js';
const SEARCH_MIGRATION = '202612080002_add_movie_search_indexes.js';
const POSTER_MIGRATION = '202612200001_add_movie_poster_public_id.js';
const requiredMigrations = [
  '202612070001_create_users.js',
  '202612070002_create_refresh_tokens.js',
  '202612070003_create_cinema_staff_assignments.js',
  CATALOG_MIGRATION,
  SEARCH_MIGRATION,
  POSTER_MIGRATION,
];
const fixture = await readCatalog();
const app = createApp({ catalogModel: createCatalogModel(db) });
const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin' });
const adminRequest = (method, path, client = app) =>
  request(client)[method](path).set('Authorization', `Bearer ${adminToken}`);
const count = async (table) => Number((await db(table).count('* as count').first()).count);

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  for (const name of requiredMigrations) await db.migrate.up({ name });
});
afterAll(async () => {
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

test('seeds 18 genres, 15 movies, 45 links and preserves IDs on rerun', async () => {
  assert.deepEqual(await seedCatalog(db, fixture), { insertedMovies: 15, insertedLinks: 45 });
  const ids = await db('movies').select('id', 'slug').orderBy('slug');
  assert.deepEqual(await seedCatalog(db, fixture), { insertedMovies: 0, insertedLinks: 0 });
  assert.deepEqual(await db('movies').select('id', 'slug').orderBy('slug'), ids);
  assert.deepEqual(
    await Promise.all(['genres', 'movies', 'movie_genres'].map(count)),
    [18, 15, 45],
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
  assert.equal(await count('movies'), 16);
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
  await db.migrate.down({ name: POSTER_MIGRATION });
  await db.migrate.down({ name: SEARCH_MIGRATION });
  await db.migrate.down({ name: CATALOG_MIGRATION });
  assert.equal(await db.schema.hasTable('movies'), false);
  assert.equal(await db.schema.hasTable('users'), true);
  await db.migrate.up({ name: CATALOG_MIGRATION });
  await db.migrate.up({ name: SEARCH_MIGRATION });
  await db.migrate.up({ name: POSTER_MIGRATION });
  await seedCatalog(db, fixture);
  assert.equal(await count('movies'), 15);
});

test('returns paginated movies to guests, excludes ended movies by default and supports the all filter', async () => {
  await seedCatalog(db, fixture);
  const first = await request(app).get('/api/v1/movies?pageSize=2');
  assert.equal(first.status, 200);
  assert.equal(first.body.data.length, 2);
  assert.deepEqual(first.body.pagination, { page: 1, pageSize: 2, total: 10, totalPages: 5 });
  first.body.data.forEach((movie) => {
    assert.notEqual(movie.status, 'ended');
    assert.equal(movieResponseSchema.safeParse(movie).success, true);
  });
  const second = await request(app).get('/api/v1/movies?pageSize=2&page=2');
  assert.equal(second.status, 200);
  assert.equal(
    second.body.data.some((m) => first.body.data.some((other) => other.id === m.id)),
    false,
  );
  const all = await request(app).get('/api/v1/movies?status=all&pageSize=100');
  assert.equal(all.body.data.length, 15);
  const ended = await request(app).get('/api/v1/movies?status=ended');
  assert.equal(ended.body.pagination.total, 5);
  const empty = await request(app).get('/api/v1/movies?page=100');
  assert.deepEqual(empty.body.data, []);
  assert.equal(empty.body.pagination.total, 10);
  for (const query of ['page=0', 'pageSize=101', 'status=invalid', 'sort=unknown']) {
    assert.equal((await request(app).get(`/api/v1/movies?${query}`)).status, 400);
  }
});

test('returns movie details by ID or slug with genres, release date and poster', async () => {
  await seedCatalog(db, fixture);
  const source = fixture.movies[0];
  const slugResponse = await request(app).get(`/api/v1/movies/by-slug/${source.slug}`);
  assert.equal(slugResponse.status, 200);
  const movie = slugResponse.body.data;
  assert.equal(movie.releaseDate, source.release_date);
  assert.equal(movie.posterUrl, source.poster_url);
  assert.equal(movie.castMembers, source.cast);
  assert.deepEqual(movie.genres.map((g) => g.slug).sort(), [...source.genres].sort());
  assert.equal(movieResponseSchema.safeParse(movie).success, true);
  const idResponse = await request(app).get(`/api/v1/movies/${movie.id}`);
  assert.equal(idResponse.status, 200);
  assert.deepEqual(idResponse.body, slugResponse.body);
  const ended = await db('movies').where({ status: 'ended' }).first();
  assert.equal((await request(app).get(`/api/v1/movies/${ended.id}`)).status, 200);
  assert.equal((await request(app).get(`/api/v1/movies/${randomUUID()}`)).status, 404);
  assert.equal((await request(app).get('/api/v1/movies/not-a-uuid')).status, 400);
  assert.equal((await request(app).get('/api/v1/movies/by-slug/not-in-catalog')).status, 404);
  assert.equal((await request(app).get('/api/v1/movies/by-slug/INVALID')).status, 400);
});

test('returns paginated genres and handles missing resources and invalid input', async () => {
  await seedCatalog(db, fixture);
  const list = await request(app).get('/api/v1/genres?pageSize=5');
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 5);
  assert.equal(list.body.pagination.total, 18);
  const detail = await request(app).get(`/api/v1/genres/${list.body.data[0].id}`);
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.body.data, list.body.data[0]);
  assert.equal((await request(app).get('/api/v1/genres?pageSize=101')).status, 400);
  assert.equal((await request(app).get('/api/v1/genres/invalid')).status, 400);
  assert.equal((await request(app).get(`/api/v1/genres/${randomUUID()}`)).status, 404);
});

test('returns the same DATE value across PostgreSQL time zones', async () => {
  await seedCatalog(db, fixture);
  for (const zone of ['UTC', 'Asia/Ho_Chi_Minh']) {
    await db.transaction(async (trx) => {
      await trx.raw("SELECT set_config('TimeZone', ?, true)", [zone]);
      const movie = await createCatalogModel(trx).findMovieBySlug(fixture.movies[0].slug);
      assert.equal(movie.releaseDate, fixture.movies[0].release_date);
    });
  }
});

test('requires authentication and the admin role for all write endpoints', async () => {
  const paths = [
    ['post', '/api/v1/genres'],
    ['patch', `/api/v1/genres/${randomUUID()}`],
    ['delete', `/api/v1/genres/${randomUUID()}`],
    ['put', `/api/v1/movies/${randomUUID()}/poster`],
    ['delete', `/api/v1/movies/${randomUUID()}/poster`],
    ['post', '/api/v1/movies'],
    ['patch', `/api/v1/movies/${randomUUID()}`],
    ['delete', `/api/v1/movies/${randomUUID()}`],
  ];
  for (const [method, path] of paths) {
    assert.equal((await request(app)[method](path)).status, 401);
    for (const role of ['customer', 'manager', 'staff']) {
      const token = await signAccessToken({ userId: randomUUID(), role });
      assert.equal(
        (await request(app)[method](path).set('Authorization', `Bearer ${token}`)).status,
        403,
      );
    }
  }
});

test('supports admin genre CRUD with 201/Location, PATCH, duplicate slugs, 404 and DELETE 204', async () => {
  const created = await adminRequest('post', '/api/v1/genres').send({
    name: 'Thể loại mới',
    slug: 'the-loai-moi',
  });
  assert.equal(created.status, 201);
  const path = `/api/v1/genres/${created.body.data.id}`;
  assert.equal(created.headers.location, path);
  assert.equal(
    (await adminRequest('post', '/api/v1/genres').send({ name: 'Trùng', slug: 'the-loai-moi' }))
      .status,
    409,
  );
  const changed = await adminRequest('patch', path).send({ name: 'Đã đổi tên' });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.name, 'Đã đổi tên');
  assert.equal(changed.body.data.slug, 'the-loai-moi');
  assert.equal((await adminRequest('patch', path).send({})).status, 422);
  const deleted = await adminRequest('delete', path);
  assert.equal(deleted.status, 204);
  assert.equal(deleted.text, '');
  assert.equal((await adminRequest('patch', path).send({ name: 'Không tồn tại' })).status, 404);
  assert.equal((await adminRequest('delete', path)).status, 404);
});

test('supports admin movie CRUD with correct DATE/DTO values, partial updates and atomic genre replacement', async () => {
  await seedCatalog(db, fixture);
  const genres = await db('genres').select('id').limit(2);
  const input = {
    title: 'Phim CRUD',
    slug: 'phim-crud',
    durationMinutes: 99,
    status: 'coming_soon',
    releaseDate: '2026-12-20',
    castMembers: 'Diễn viên mẫu',
    genreIds: [genres[0].id],
  };
  const created = await adminRequest('post', '/api/v1/movies').send(input);
  assert.equal(created.status, 201);
  const movie = created.body.data;
  const path = `/api/v1/movies/${movie.id}`;
  assert.equal(created.headers.location, path);
  assert.equal(movie.releaseDate, input.releaseDate);
  assert.equal(movie.castMembers, input.castMembers);
  assert.equal(movie.posterUrl, null);
  assert.equal(movieResponseSchema.safeParse(movie).success, true);
  const before = await db('movies').where({ id: movie.id }).first();
  const changed = await adminRequest('patch', path).send({
    title: 'Đã sửa',
    genreIds: [genres[1].id],
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.data.releaseDate, input.releaseDate);
  assert.equal(changed.body.data.durationMinutes, 99);
  assert.deepEqual(
    changed.body.data.genres.map((g) => g.id),
    [genres[1].id],
  );
  const after = await db('movies').where({ id: movie.id }).first();
  assert.ok(after.updated_at >= before.updated_at);
  const cleared = await adminRequest('patch', path).send({ releaseDate: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.data.releaseDate, null);
  assert.deepEqual(
    cleared.body.data.genres.map((g) => g.id),
    [genres[1].id],
  );
  assert.equal((await adminRequest('delete', path)).status, 204);
  assert.equal(await db('movie_genres').where({ movie_id: movie.id }).first(), undefined);
  assert.equal((await adminRequest('delete', path)).status, 404);
  assert.equal((await adminRequest('patch', path).send({ title: 'Không tồn tại' })).status, 404);
});

test('handles movie business errors without partial writes or leaked SQL errors', async () => {
  await seedCatalog(db, fixture);
  const movie = await db('movies').where({ status: 'coming_soon' }).first();
  const genres = await db('genres').limit(2);
  const path = `/api/v1/movies/${movie.id}`;
  const links = await db('movie_genres').where({ movie_id: movie.id }).orderBy('genre_id');
  const invalidGenre = await adminRequest('patch', path).send({
    title: 'Không được lưu',
    genreIds: [randomUUID()],
  });
  assert.equal(invalidGenre.status, 422);
  assert.equal(invalidGenre.body.error.code, 'INVALID_GENRES');
  assert.deepEqual(invalidGenre.body.error.details.formErrors, []);
  assert.ok(invalidGenre.body.error.details.fieldErrors.genreIds[0]);
  assert.equal((await db('movies').where({ id: movie.id }).first()).title, movie.title);
  assert.deepEqual(
    await db('movie_genres').where({ movie_id: movie.id }).orderBy('genre_id'),
    links,
  );
  const duplicate = await adminRequest('post', '/api/v1/movies').send({
    title: 'Trùng slug',
    slug: movie.slug,
    durationMinutes: 100,
    status: 'coming_soon',
    genreIds: [genres[0].id],
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'SLUG_EXISTS');
  assert.equal(duplicate.body.error.stack, undefined);
  assert.equal(await count('movies'), 15);
  // Test rollback after updating the movie and deleting its previous genre links.
  const triggerName = 'reject_catalog_link';
  await db.raw(
    `CREATE FUNCTION ${triggerName}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END $$`,
  );
  await db.raw(
    `CREATE TRIGGER ${triggerName} BEFORE INSERT ON movie_genres FOR EACH ROW EXECUTE FUNCTION ${triggerName}()`,
  );
  try {
    await assert.rejects(
      createCatalogModel(db).updateMovie(movie.id, {
        title: 'Phải rollback',
        genreIds: [genres[1].id],
      }),
    );
    assert.equal((await db('movies').where({ id: movie.id }).first()).title, movie.title);
    assert.deepEqual(
      await db('movie_genres').where({ movie_id: movie.id }).orderBy('genre_id'),
      links,
    );
  } finally {
    await db.raw(`DROP TRIGGER ${triggerName} ON movie_genres`);
    await db.raw(`DROP FUNCTION ${triggerName}()`);
  }
});

test('validates age ratings on PATCH against the stored movie status', async () => {
  await seedCatalog(db, fixture);
  const movie = await db('movies').where({ status: 'coming_soon' }).first();
  const path = `/api/v1/movies/${movie.id}`;
  assert.equal((await adminRequest('patch', path).send({ ageRating: null })).status, 200);
  const missingRating = await adminRequest('patch', path).send({ status: 'now_showing' });
  assert.equal(missingRating.status, 422);
  assert.equal(missingRating.body.error.code, 'INVALID_MOVIE_STATE');
  assert.deepEqual(missingRating.body.error.details.formErrors, []);
  assert.ok(missingRating.body.error.details.fieldErrors.ageRating[0]);
  assert.equal(
    (await adminRequest('patch', path).send({ status: 'now_showing', ageRating: 'T16' })).status,
    200,
  );
  assert.equal((await adminRequest('patch', path).send({ ageRating: null })).status, 422);
  assert.equal(
    (await adminRequest('patch', path).send({ status: 'coming_soon', ageRating: null })).status,
    200,
  );
});

test('rejects deletion of in-use genres and movies referenced by simulated showtimes', async () => {
  await seedCatalog(db, fixture);
  const link = await db('movie_genres').first();
  assert.equal((await adminRequest('delete', `/api/v1/genres/${link.genre_id}`)).status, 409);
  // Test the foreign key contract only; this does not replace the actual showtimes migration.
  await db.schema.createTable('catalog_showtime_refs', (table) => {
    table.uuid('movie_id').notNullable().references('id').inTable('movies').onDelete('RESTRICT');
  });
  try {
    await db('catalog_showtime_refs').insert({ movie_id: link.movie_id });
    const blocked = await adminRequest('delete', `/api/v1/movies/${link.movie_id}`);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.code, 'RESOURCE_IN_USE');
    assert.ok(await db('movies').where({ id: link.movie_id }).first());
  } finally {
    await db.schema.dropTable('catalog_showtime_refs');
  }
});


test('searches accented titles, combines filters, sorts and keeps pagination totals consistent', async () => {
  await seedCatalog(db, fixture);
  const target = await db('movies').where({ slug: 'ngay-con-con-me-2026' }).first();
  const genre = await db('movie_genres').where({ movie_id: target.id }).first();
  const result = await request(app).get('/api/v1/movies').query({
    q: 'con me', genreId: genre.genre_id, ageRating: target.age_rating,
    status: target.status, sort: 'title_asc', pageSize: 1,
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.pagination.total, 1);
  assert.equal(result.body.data[0].id, target.id);
  const original = await request(app).get('/api/v1/movies').query({ q: 'inside out', status: 'all' });
  assert.equal(original.status, 200);
  assert.equal(original.body.data[0].slug, 'nhung-manh-ghep-cam-xuc-2');
  const sorted = await request(app).get('/api/v1/movies').query({ status: 'all', sort: 'release_asc' });
  assert.equal(sorted.status, 200);
  const dates = sorted.body.data.map((movie) => movie.releaseDate);
  assert.deepEqual(dates, [...dates].sort());
});

test('returns bounded suggestions and treats wildcard and injection text literally', async () => {
  await seedCatalog(db, fixture);
  const suggestions = await request(app).get('/api/v1/movies/suggest').query({ q: 'dune', limit: 1 });
  assert.equal(suggestions.status, 200);
  assert.equal(suggestions.body.data.length, 1);
  assert.match(suggestions.body.data[0].title, /Dune/i);
  assert.equal(Object.hasOwn(suggestions.body.data[0], 'description'), false);
  const ended = await request(app).get('/api/v1/movies/suggest').query({ q: 'inside out' });
  assert.equal(ended.status, 200);
  assert.deepEqual(ended.body.data, []);
  const all = await request(app).get('/api/v1/movies/suggest').query({ q: 'inside out', status: 'all' });
  assert.equal(all.body.data[0].slug, 'nhung-manh-ghep-cam-xuc-2');
  for (const q of ['%%', "' OR 1=1 --", 'not-a-real-title']) {
    const result = await request(app).get('/api/v1/movies/suggest').query({ q });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.data, []);
  }
  for (const query of [{ q: 'a' }, { q: 'dune', limit: 11 }, { q: 'dune', genreId: 'bad' }]) {
    assert.equal((await request(app).get('/api/v1/movies/suggest').query(query)).status, 400);
  }
  assert.equal((await request(app).get('/api/v1/movies').query({ sort: 'title; DROP TABLE movies' })).status, 400);
});

const png = await sharp({ create: { width: 2, height: 3, channels: 3, background: 'red' } })
  .png()
  .toBuffer();
const posterBody = { image: png.toString('base64'), mimeType: 'image/png' };

async function posterSetup(overrides = {}) {
  await seedCatalog(db, fixture);
  const movie = await db('movies').first();
  const removed = [];
  const storage = {
    async upload(buffer, publicId) {
      assert.equal((await sharp(buffer).metadata()).format, 'webp');
      return 'https://res.cloudinary.com/x9plhzeb/image/upload/v1/' + publicId + '.webp';
    },
    async remove(id) {
      removed.push(id);
    },
    ...overrides,
  };
  const model = createCatalogModel(db);
  const api = createApp({ catalogModel: model, posterStorage: storage });
  const path = '/api/v1/movies/' + movie.id;
  const send = (method, url = path + '/poster') => adminRequest(method, url, api);
  const row = () => db('movies').where({ id: movie.id }).first();
  return { api, movie, model, path, row, send, removed };
}

test('uploads and replaces a poster, keeps its ID private and cleans up after deleting the movie', async () => {
  const { api, send, path, row, removed, movie } = await posterSetup();
  await db('movies').where({ id: movie.id }).update({ slug: 'poster' });
  const result = await send('put').send(posterBody).expect(200);
  const slug = await request(api).get('/api/v1/movies/by-slug/poster').expect(200);
  assert.equal(slug.body.data.posterUrl, result.body.data.posterUrl);
  const first = await row();
  assert.ok(first.poster_public_id);
  assert.equal(result.body.data.posterUrl, first.poster_url);
  assert.deepEqual(removed, []);
  const detail = await request(api).get(path).expect(200);
  assert.deepEqual(detail.body.data, result.body.data);
  assert.equal(
    'posterPublicId' in detail.body.data || 'poster_public_id' in detail.body.data,
    false,
  );
  await send('patch', path).send({ posterUrl: null }).expect(409);
  await send('patch', path).send({ title: 'Tên mới' }).expect(200);
  assert.equal((await row()).poster_url, first.poster_url);
  const jpeg = await sharp(png).jpeg().toBuffer();
  await send('put')
    .send({ image: jpeg.toString('base64'), mimeType: 'image/jpeg' })
    .expect(200);
  const second = await row();
  assert.notEqual(second.poster_public_id, first.poster_public_id);
  assert.deepEqual(removed, [first.poster_public_id]);
  await send('delete', path).expect(204);
  assert.deepEqual(removed, [first.poster_public_id, second.poster_public_id]);
});

test('detaches local and uploaded posters without deleting SVG files or cleaning up twice', async () => {
  const { send, row, removed } = await posterSetup();
  await send('delete').expect(204);
  assert.equal((await row()).poster_url, null);
  assert.deepEqual(removed, []);
  const webp = await sharp(png).webp().toBuffer();
  await send('put')
    .send({ image: webp.toString('base64'), mimeType: 'image/webp' })
    .expect(200);
  const uploaded = await row();
  await send('delete').expect(204);
  await send('delete').expect(204);
  assert.equal((await row()).poster_public_id, null);
  assert.equal((await row()).poster_url, null);
  assert.deepEqual(removed, [uploaded.poster_public_id]);
  await send('delete', '/api/v1/movies/' + randomUUID() + '/poster').expect(404);
});

test('rejects malformed, mismatched and oversized images before upload, checking auth before JSON', async () => {
  let uploads = 0;
  const { api, path, send } = await posterSetup({
    upload() {
      uploads++;
    },
  });
  const large = { ...posterBody, image: 'a'.repeat(513 * 1024) };
  await request(api)
    .put(path + '/poster')
    .send(large)
    .expect(401);
  await send('put').send(large).expect(413);
  await send('put')
    .send({ ...posterBody, image: Buffer.alloc(350 * 1024 + 1).toString('base64') })
    .expect(413);
  for (const data of [
    { ...posterBody, image: 'not-base64' },
    { ...posterBody, mimeType: 'image/jpeg' },
    { ...posterBody, mimeType: 'image/svg+xml' },
    { ...posterBody, image: png.subarray(0, 12).toString('base64') },
  ])
    await send('put').send(data).expect(422);
  await send('put', '/api/v1/movies/' + randomUUID() + '/poster')
    .send(posterBody)
    .expect(404);
  assert.equal(uploads, 0);
});

test('keeps the old poster on provider errors and never returns provider diagnostics', async () => {
  const { send, movie, row, removed } = await posterSetup({
    async upload() {
      throw new Error('private diagnostic');
    },
  });
  const res = await send('put').send(posterBody).expect(502);
  assert.equal(res.body.error.code, 'POSTER_UPLOAD_FAILED');
  assert.doesNotMatch(res.text, /private diagnostic/);
  assert.equal(removed.length, 1);
  assert.equal((await row()).poster_url, movie.poster_url);
});

test('removes only the new upload when a database write fails', async () => {
  const { send, movie, row, removed } = await posterSetup();
  await db.raw('ALTER TABLE ?? ADD CONSTRAINT fail_poster CHECK (poster_public_id IS NULL)', [
    schema + '.movies',
  ]);
  try {
    await send('put').send(posterBody).expect(500);
    assert.equal((await row()).poster_url, movie.poster_url);
    assert.equal(removed.length, 1);
    assert.match(removed[0], /^cinema\/posters\//);
  } finally {
    await db.raw('ALTER TABLE ?? DROP CONSTRAINT fail_poster', [schema + '.movies']);
  }
});

test('without Cloudinary only poster operations are unavailable', async () => {
  const { path, model } = await posterSetup();
  const local = createApp({ catalogModel: model, posterStorage: null });
  for (const method of ['put', 'delete']) {
    const req = adminRequest(method, path + '/poster', local);
    await (method === 'put' ? req.send(posterBody) : req).expect(503);
  }
  await request(local).get(path).expect(200);
});

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createCatalogModel } from '../src/models/catalog.model.js';
import { createShowtimeModel } from '../src/models/showtime.model.js';
import { signAccessToken } from '../src/services/token.service.js';

const connection = process.env.SHOWTIME_TEST_DATABASE_URL;

if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error(
    'Set SHOWTIME_TEST_DATABASE_URL to a dedicated database ending in _test',
  );
}

const schema = `showtime_test_${randomUUID().replaceAll('-', '')}`;

const admin = createKnex({
  client: 'pg',
  connection,
  pool: { min: 0, max: 1 },
});

const db = createKnex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  pool: { min: 0, max: 2 },
  migrations: {
    directory: fileURLToPath(
      new URL('../src/db/migrations/', import.meta.url),
    ),
    schemaName: schema,
  },
});

const requiredMigrations = [
  '202612080001_create_movie_catalog.js',
  '202612090001_create_cinemas.js',
  '202612090002_create_screens.js',
  '202612090007_create_showtimes.js',
];

const app = createApp({
  catalogModel: createCatalogModel(db),
  showtimeModel: createShowtimeModel(db),
});

let cinemaId;
let movieId;
let screenId;

async function insertShowtime(startsAt, format = '2D') {
  const [showtime] = await db('showtimes')
    .insert({
      movie_id: movieId,
      screen_id: screenId,
      format,
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 2 * 60 * 60 * 1000),
      status: 'on_sale',
    })
    .returning('*');

  return showtime;
}

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);

  for (const name of requiredMigrations) {
    await db.migrate.up({ name });
  }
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
  await db('showtimes').delete();
  await db('screens').delete();
  await db('movies').delete();
  await db('cinemas').delete();

  const [cinema] = await db('cinemas')
    .insert({
      name: 'Rạp integration test',
      slug: 'rap-integration-test',
      address: '123 Đường Test',
      city: 'Ho Chi Minh',
      is_active: true,
    })
    .returning('id');

  cinemaId = cinema.id;

  const [screen] = await db('screens')
    .insert({
      cinema_id: cinemaId,
      name: 'Phòng 1',
      is_active: true,
    })
    .returning('id');

  screenId = screen.id;

  const [movie] = await db('movies')
    .insert({
      title: 'Phim integration test',
      slug: 'phim-integration-test',
      duration_minutes: 120,
      status: 'now_showing',
      age_rating: 'T13',
    })
    .returning('id');

  movieId = movie.id;

  await insertShowtime('2026-12-20T06:00:00+07:00', '2D');
  await insertShowtime('2026-12-20T12:00:00+07:00', '2D');
  await insertShowtime('2026-12-20T23:59:00+07:00', '3D');
  await insertShowtime('2026-12-21T00:00:00+07:00', '2D');
});

test('returns showtimes within the requested Vietnam calendar date', async () => {
  const response = await request(app)
    .get('/api/v1/showtimes')
    .query({ date: '2026-12-20' });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 3);

  const returnedIds = response.body.data.map((item) => item.id);
  const allIds = await db('showtimes')
    .where('starts_at', '<', '2026-12-21T00:00:00+07:00')
    .orderBy('starts_at', 'asc')
    .pluck('id');

  assert.deepEqual(returnedIds, allIds);
});

test('filters by morning time slot and format using real PostgreSQL SQL', async () => {
  const response = await request(app)
    .get('/api/v1/showtimes')
    .query({
      date: '2026-12-20',
      timeSlot: 'morning',
      format: '2D',
      cinemaId,
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 1);
  assert.equal(response.body.data[0].format, '2D');
  assert.equal(response.body.data[0].cinemaId, cinemaId);
  assert.equal(response.body.data[0].screenId, screenId);
});

test('keeps the movie and its showtimes when an admin tries to delete a scheduled movie', async () => {
  const token = await signAccessToken({ userId: randomUUID(), role: 'admin' });
  const showtimeIds = () => db('showtimes').where({ movie_id: movieId }).orderBy('id').pluck('id');
  const before = await showtimeIds();
  assert.ok(before.length > 0);

  const response = await request(app)
    .delete(`/api/v1/movies/${movieId}`)
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'RESOURCE_IN_USE');
  assert.ok(await db('movies').where({ id: movieId }).first());
  assert.deepEqual(await showtimeIds(), before);
});

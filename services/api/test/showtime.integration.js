import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { createApp } from '../src/app.js';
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

test('POST /api/v1/showtimes creates scheduled showtime, prevents overlap, allows back-to-back, rejects inactive screen and enforces manager scope', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
  const [otherCinema] = await db('cinemas')
    .insert({
      name: 'Rạp khác',
      slug: 'rap-khac-ops',
      address: '456 Đường Khác',
      city: 'Ha Noi',
      is_active: true,
    })
    .returning('id');
  const [otherScreen] = await db('screens')
    .insert({ cinema_id: otherCinema.id, name: 'Phòng B', is_active: true })
    .returning('id');
  const [inactiveScreen] = await db('screens')
    .insert({ cinema_id: cinemaId, name: 'Phòng Tắt', is_active: false })
    .returning('id');

  const managerToken = await signAccessToken({
    userId: randomUUID(),
    role: 'manager',
    cinemaIds: [cinemaId],
  });

  const created = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-22T10:00:00+07:00',
      endsAt: '2026-12-22T12:00:00+07:00',
    });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.status, 'scheduled');

  const overlap = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '3D',
      startsAt: '2026-12-22T11:30:00+07:00',
      endsAt: '2026-12-22T13:30:00+07:00',
    });
  assert.equal(overlap.status, 409);
  assert.equal(overlap.body.error.code, 'SHOWTIME_OVERLAP');

  const backToBack = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-22T12:00:00+07:00',
      endsAt: '2026-12-22T14:00:00+07:00',
    });
  assert.equal(backToBack.status, 201);

  const inactiveRes = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId: inactiveScreen.id,
      format: '2D',
      startsAt: '2026-12-22T15:00:00+07:00',
      endsAt: '2026-12-22T17:00:00+07:00',
    });
  assert.equal(inactiveRes.status, 404);
  assert.equal(inactiveRes.body.error.code, 'SCREEN_NOT_FOUND');

  const outOfScope = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      movieId,
      screenId: otherScreen.id,
      format: '2D',
      startsAt: '2026-12-22T15:00:00+07:00',
      endsAt: '2026-12-22T17:00:00+07:00',
    });
  assert.equal(outOfScope.status, 404);
  assert.equal(outOfScope.body.error.code, 'NOT_FOUND');
});

test('PATCH /api/v1/showtimes/:id edits scheduled showtime, allows self-overlap shift, blocks other overlap and non-scheduled edits', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const s1 = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-23T10:00:00+07:00',
      endsAt: '2026-12-23T12:00:00+07:00',
    });
  const s2 = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-23T14:00:00+07:00',
      endsAt: '2026-12-23T16:00:00+07:00',
    });

  const selfShift = await request(app)
    .patch(`/api/v1/showtimes/${s1.body.data.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      startsAt: '2026-12-23T10:30:00+07:00',
      endsAt: '2026-12-23T12:30:00+07:00',
      format: '3D',
    });
  assert.equal(selfShift.status, 200);
  assert.equal(selfShift.body.data.format, '3D');

  const conflictOther = await request(app)
    .patch(`/api/v1/showtimes/${s1.body.data.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      startsAt: '2026-12-23T13:30:00+07:00',
      endsAt: '2026-12-23T15:00:00+07:00',
    });
  assert.equal(conflictOther.status, 409);
  assert.equal(conflictOther.body.error.code, 'SHOWTIME_OVERLAP');

  await request(app)
    .patch(`/api/v1/showtimes/${s2.body.data.id}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'on_sale' });

  const editOnSale = await request(app)
    .patch(`/api/v1/showtimes/${s2.body.data.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ format: 'IMAX' });
  assert.equal(editOnSale.status, 409);
  assert.equal(editOnSale.body.error.code, 'SHOWTIME_NOT_EDITABLE');
});

test('PATCH /api/v1/showtimes/:id/status transitions scheduled -> on_sale -> started -> completed and rejects invalid jumps', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const created = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-24T10:00:00+07:00',
      endsAt: '2026-12-24T12:00:00+07:00',
    });
  const id = created.body.data.id;

  const jump = await request(app)
    .patch(`/api/v1/showtimes/${id}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'started' });
  assert.equal(jump.status, 409);
  assert.equal(jump.body.error.code, 'INVALID_SHOWTIME_STATUS_TRANSITION');

  for (const status of ['on_sale', 'started', 'completed']) {
    const res = await request(app)
      .patch(`/api/v1/showtimes/${id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, status);
  }

  const backward = await request(app)
    .patch(`/api/v1/showtimes/${id}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'on_sale' });
  assert.equal(backward.status, 409);
  assert.equal(backward.body.error.code, 'INVALID_SHOWTIME_STATUS_TRANSITION');
});

test('GET /api/v1/admin/showtimes returns all statuses/cinemas for admin and scopes manager to assigned cinemas', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
  const [otherCinema] = await db('cinemas')
    .insert({
      name: 'Rạp 2',
      slug: 'rap-2-admin-list',
      address: '789 Test',
      city: 'Ha Noi',
      is_active: true,
    })
    .returning('id');
  const [otherScreen] = await db('screens')
    .insert({ cinema_id: otherCinema.id, name: 'Phòng 2', is_active: true })
    .returning('id');

  await db('showtimes').insert({
    movie_id: movieId,
    screen_id: otherScreen.id,
    format: 'IMAX',
    starts_at: '2026-12-25T10:00:00+07:00',
    ends_at: '2026-12-25T12:00:00+07:00',
    status: 'scheduled',
  });

  const adminRes = await request(app)
    .get('/api/v1/admin/showtimes')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.body.data.length, 5);

  const managerToken = await signAccessToken({
    userId: randomUUID(),
    role: 'manager',
    cinemaIds: [otherCinema.id],
  });
  const managerRes = await request(app)
    .get('/api/v1/admin/showtimes')
    .set('Authorization', `Bearer ${managerToken}`);
  assert.equal(managerRes.status, 200);
  assert.equal(managerRes.body.data.length, 1);
  assert.equal(managerRes.body.data[0].cinemaId, otherCinema.id);
  assert.equal(managerRes.body.data[0].status, 'scheduled');
});

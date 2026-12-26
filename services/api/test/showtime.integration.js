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
  '202612090004_create_pricing_rules.js',
  '202612090007_create_showtimes.js',
  '202612200001_add_movie_poster_public_id.js',
];

const removedPosters = [];
const app = createApp({
  posterStorage: { async remove(id) { removedPosters.push(id); } },
  catalogModel: createCatalogModel(db),
  showtimeModel: createShowtimeModel(db),
});

let cinemaId;
let movieId;
let screenId;

function getFutureVietnamDate(daysAhead) {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const TARGET_DATE = getFutureVietnamDate(10);
const NEXT_DATE = getFutureVietnamDate(11);

async function insertShowtime(
  startsAt,
  format = '2D',
  { status = 'on_sale', targetMovieId = movieId } = {},
) {
  const [showtime] = await db('showtimes')
    .insert({
      movie_id: targetMovieId,
      screen_id: screenId,
      format,
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + 2 * 60 * 60 * 1000),
      status,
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
  await db('pricing_rules').delete();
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

  await insertShowtime(`${TARGET_DATE}T06:00:00+07:00`, '2D');
  await insertShowtime(`${TARGET_DATE}T12:00:00+07:00`, '2D');
  await insertShowtime(`${TARGET_DATE}T23:59:00+07:00`, '3D');
  await insertShowtime(`${NEXT_DATE}T00:00:00+07:00`, '2D');
});

test('returns paginated future showtimes within the requested Vietnam calendar date and excludes past showtimes', async () => {
  // Suất trong quá khứ dù vẫn status = on_sale cũng phải bị loại khỏi route công khai.
  const pastDate = getFutureVietnamDate(-2);
  await insertShowtime(`${pastDate}T10:00:00+07:00`, '2D');

  const pastRes = await request(app)
    .get('/api/v1/showtimes')
    .query({ date: pastDate });
  assert.equal(pastRes.status, 200);
  assert.equal(pastRes.body.data.length, 0);
  assert.equal(pastRes.body.pagination.total, 0);

  const response = await request(app)
    .get('/api/v1/showtimes')
    .query({ date: TARGET_DATE });

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 3);
  assert.deepEqual(response.body.pagination, {
    page: 1,
    pageSize: 20,
    total: 3,
    totalPages: 1,
  });

  const returnedIds = response.body.data.map((item) => item.id);
  const allIds = await db('showtimes')
    .where('starts_at', '>=', `${TARGET_DATE}T00:00:00+07:00`)
    .where('starts_at', '<', `${NEXT_DATE}T00:00:00+07:00`)
    .orderBy('starts_at', 'asc')
    .pluck('id');

  assert.deepEqual(returnedIds, allIds);
});

test('filters by movieId, morning time slot, format and pagination using real PostgreSQL SQL', async () => {
  const [otherMovie] = await db('movies')
    .insert({
      title: 'Phim phụ test movieId',
      slug: 'phim-phu-test-movieid',
      duration_minutes: 100,
      status: 'now_showing',
      age_rating: 'P',
    })
    .returning('id');
  await insertShowtime(`${TARGET_DATE}T08:00:00+07:00`, '2D', { targetMovieId: otherMovie.id });

  const byMovie = await request(app)
    .get('/api/v1/showtimes')
    .query({ date: TARGET_DATE, movieId: otherMovie.id });
  assert.equal(byMovie.status, 200);
  assert.equal(byMovie.body.data.length, 1);
  assert.equal(byMovie.body.data[0].movieId, otherMovie.id);

  const paged = await request(app)
    .get('/api/v1/showtimes')
    .query({ date: TARGET_DATE, movieId, page: 2, pageSize: 2 });
  assert.equal(paged.status, 200);
  assert.equal(paged.body.data.length, 1);
  assert.deepEqual(paged.body.pagination, {
    page: 2,
    pageSize: 2,
    total: 3,
    totalPages: 2,
  });

  const response = await request(app)
    .get('/api/v1/showtimes')
    .query({
      date: TARGET_DATE,
      movieId,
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

test('GET /api/v1/showtimes/:id hides scheduled showtimes (404) while returning on_sale showtimes', async () => {
  const scheduled = await insertShowtime(`${NEXT_DATE}T15:00:00+07:00`, '2D', {
    status: 'scheduled',
  });
  const onSale = await insertShowtime(`${NEXT_DATE}T18:00:00+07:00`, '2D', {
    status: 'on_sale',
  });

  const scheduledRes = await request(app).get(`/api/v1/showtimes/${scheduled.id}`);
  assert.equal(scheduledRes.status, 404);
  assert.equal(scheduledRes.body.error.code, 'SHOWTIME_NOT_FOUND');

  const onSaleRes = await request(app).get(`/api/v1/showtimes/${onSale.id}`);
  assert.equal(onSaleRes.status, 200);
  assert.equal(onSaleRes.body.data.id, onSale.id);
  assert.equal(onSaleRes.body.data.status, 'on_sale');
});

test('GET /api/v1/showtimes/:id resolves real pricing_rules for weekday vs weekend in Asia/Ho_Chi_Minh timezone and handles missing rule or inactive venue', async () => {
  await db('pricing_rules').insert([
    {
      format: '2D',
      day_type: 'weekday',
      base_price: 75000,
      format_surcharge: 0,
      vip_multiplier: 1.25,
      couple_multiplier: 2.1,
    },
    {
      format: '2D',
      day_type: 'weekend',
      base_price: 95000,
      format_surcharge: 10000,
      vip_multiplier: 1.3,
      couple_multiplier: 2.2,
    },
  ]);

  // 2026-12-20T17:00:00Z = Monday 2026-12-21 00:00+07:00 (weekday in Vietnam)
  const weekdayShowtime = await insertShowtime('2026-12-20T17:00:00.000Z', '2D');
  // 2026-12-18T17:30:00Z = Saturday 2026-12-19 00:30+07:00 (weekend in Vietnam)
  const weekendShowtime = await insertShowtime('2026-12-18T17:30:00.000Z', '2D');
  // IMAX has no pricing_rules row configured -> pricing must be null
  const unpricedShowtime = await insertShowtime('2026-12-21T10:00:00+07:00', 'IMAX');

  const weekdayRes = await request(app).get(`/api/v1/showtimes/${weekdayShowtime.id}`);
  assert.equal(weekdayRes.status, 200);
  assert.deepEqual(weekdayRes.body.data.pricing, {
    basePrice: 75000,
    formatSurcharge: 0,
    vipMultiplier: 1.25,
    coupleMultiplier: 2.1,
  });

  const weekendRes = await request(app).get(`/api/v1/showtimes/${weekendShowtime.id}`);
  assert.equal(weekendRes.status, 200);
  assert.deepEqual(weekendRes.body.data.pricing, {
    basePrice: 95000,
    formatSurcharge: 10000,
    vipMultiplier: 1.3,
    coupleMultiplier: 2.2,
  });

  const unpricedRes = await request(app).get(`/api/v1/showtimes/${unpricedShowtime.id}`);
  assert.equal(unpricedRes.status, 200);
  assert.equal(unpricedRes.body.data.pricing, null);

  await db('screens').where({ id: screenId }).update({ is_active: false });
  const inactiveScreenRes = await request(app).get(`/api/v1/showtimes/${weekdayShowtime.id}`);
  assert.equal(inactiveScreenRes.status, 404);
  assert.equal(inactiveScreenRes.body.error.code, 'SHOWTIME_NOT_FOUND');
});

test('keeps the movie and its showtimes when an admin tries to delete a scheduled movie', async () => {
  const token = await signAccessToken({ userId: randomUUID(), role: 'admin' });
  const showtimeIds = () => db('showtimes').where({ movie_id: movieId }).orderBy('id').pluck('id');
  const posterId = 'cinema/posters/' + randomUUID();
  await db('movies').where({ id: movieId }).update({ poster_public_id: posterId });
  const before = await showtimeIds();
  assert.ok(before.length > 0);

  const response = await request(app)
    .delete(`/api/v1/movies/${movieId}`)
    .set('Authorization', `Bearer ${token}`);

  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'RESOURCE_IN_USE');
  assert.equal((await db('movies').where({ id: movieId }).first()).poster_public_id, posterId);
  assert.deepEqual(removedPosters, []);
  assert.deepEqual(await showtimeIds(), before);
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
      endsAt: '2026-12-23T15:30:00+07:00',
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

test('POST /showtimes rejects ended movie with 409 MOVIE_ENDED and allows coming_soon', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const [endedMovie] = await db('movies')
    .insert({
      title: 'Phim đã ngừng chiếu',
      slug: 'phim-da-ngung-chieu',
      duration_minutes: 120,
      status: 'ended',
      age_rating: 'T13',
    })
    .returning('id');

  const [comingSoonMovie] = await db('movies')
    .insert({
      title: 'Phim sắp chiếu',
      slug: 'phim-sap-chieu',
      duration_minutes: 120,
      status: 'coming_soon',
      age_rating: 'T13',
    })
    .returning('id');

  const endedRes = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId: endedMovie.id,
      screenId,
      format: '2D',
      startsAt: '2026-12-26T10:00:00+07:00',
      endsAt: '2026-12-26T12:00:00+07:00',
    });
  assert.equal(endedRes.status, 409);
  assert.equal(endedRes.body.error.code, 'MOVIE_ENDED');

  const comingSoonRes = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId: comingSoonMovie.id,
      screenId,
      format: '2D',
      startsAt: '2026-12-26T10:00:00+07:00',
      endsAt: '2026-12-26T12:00:00+07:00',
    });
  assert.equal(comingSoonRes.status, 201);
  assert.equal(comingSoonRes.body.data.movieId, comingSoonMovie.id);
});

test('POST /showtimes enforces movie duration', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const tooShort = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-26T13:00:00+07:00',
      endsAt: '2026-12-26T14:30:00+07:00',
    });
  assert.equal(tooShort.status, 422);
  assert.equal(tooShort.body.error.code, 'VALIDATION_ERROR');

  const exactDuration = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-26T13:00:00+07:00',
      endsAt: '2026-12-26T15:00:00+07:00',
    });
  assert.equal(exactDuration.status, 201);
});

test('PATCH /showtimes/:id rejects edits and opening sales for ended movies', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const created = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-27T10:00:00+07:00',
      endsAt: '2026-12-27T12:00:00+07:00',
    });
  assert.equal(created.status, 201);

  const [endedMovie] = await db('movies')
    .insert({
      title: 'Phim đã kết thúc',
      slug: 'phim-da-ket-thuc-patch',
      duration_minutes: 120,
      status: 'ended',
      age_rating: 'T13',
    })
    .returning('id');

  const switchToEnded = await request(app)
    .patch(`/api/v1/showtimes/${created.body.data.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ movieId: endedMovie.id });
  assert.equal(switchToEnded.status, 409);
  assert.equal(switchToEnded.body.error.code, 'MOVIE_ENDED');

  // Simulate a legacy inconsistent row: the catalog API now prevents this transition.
  await db('movies').where({ id: movieId }).update({ status: 'ended' });

  const editFormatOnly = await request(app)
    .patch(`/api/v1/showtimes/${created.body.data.id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ format: '3D' });
  assert.equal(editFormatOnly.status, 409);
  assert.equal(editFormatOnly.body.error.code, 'MOVIE_ENDED');

  const openSale = await request(app)
    .patch(`/api/v1/showtimes/${created.body.data.id}/status`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'on_sale' });
  assert.equal(openSale.status, 409);
  assert.equal(openSale.body.error.code, 'MOVIE_ENDED');
});

test('PATCH /movies/:id rejects ending a movie with unfinished scheduled/on-sale or started showtimes', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
  await db('showtimes').where({ movie_id: movieId }).delete();

  for (const status of ['scheduled', 'on_sale', 'started']) {
    const now = Date.now();
    const startsAt = new Date(now - 30 * 60 * 1000);
    const endsAt = new Date(now + 90 * 60 * 1000);
    await db('showtimes').insert({
      movie_id: movieId,
      screen_id: screenId,
      format: '2D',
      starts_at: startsAt,
      ends_at: endsAt,
      status,
    });

    const response = await request(app)
      .patch(`/api/v1/movies/${movieId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ended' });
    assert.equal(response.status, 409);
    assert.equal(response.body.error.code, 'MOVIE_HAS_ACTIVE_SHOWTIMES');
    assert.equal((await db('movies').where({ id: movieId }).first()).status, 'now_showing');
    await db('showtimes').where({ movie_id: movieId }).delete();
  }
});

test('PATCH /movies/:id allows ending a movie after its showtimes have completed', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
  await db('showtimes').where({ movie_id: movieId }).update({ status: 'completed' });

  const response = await request(app)
    .patch(`/api/v1/movies/${movieId}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ status: 'ended' });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, 'ended');
});

test('concurrent movie ending and showtime creation cannot leave an ended movie with a new showtime', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
  await db('showtimes').where({ movie_id: movieId }).delete();
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
  const headers = { Authorization: `Bearer ${adminToken}` };

  const [createResponse, endResponse] = await Promise.all([
    request(app).post('/api/v1/showtimes').set(headers).send({
      movieId,
      screenId,
      format: '2D',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    }),
    request(app).patch(`/api/v1/movies/${movieId}`).set(headers).send({ status: 'ended' }),
  ]);
  const movie = await db('movies').where({ id: movieId }).first();
  const createdShowtimes = await db('showtimes')
    .where({ movie_id: movieId })
    .whereIn('status', ['scheduled', 'on_sale', 'started']);

  if (movie.status === 'ended') {
    assert.equal(endResponse.status, 200);
    assert.equal(createResponse.status, 409);
    assert.equal(createResponse.body.error.code, 'MOVIE_ENDED');
    assert.equal(createdShowtimes.length, 0);
  } else {
    assert.equal(movie.status, 'now_showing');
    assert.equal(createResponse.status, 201);
    assert.equal(endResponse.status, 409);
    assert.equal(endResponse.body.error.code, 'MOVIE_HAS_ACTIVE_SHOWTIMES');
    assert.ok(createdShowtimes.some((showtime) => showtime.id === createResponse.body.data.id));
  }
});

test('PATCH /showtimes/:id enforces duration when only one end changes', async () => {
  const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });

  const created = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-27T10:00:00+07:00',
      endsAt: '2026-12-27T12:00:00+07:00',
    });
  assert.equal(created.status, 201);
  const id = created.body.data.id;

  const endBeforeStart = await request(app)
    .patch(`/api/v1/showtimes/${id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ endsAt: '2026-12-27T09:00:00+07:00' });
  assert.equal(endBeforeStart.status, 422);
  assert.equal(endBeforeStart.body.error.code, 'VALIDATION_ERROR');

  const shortEnd = await request(app)
    .patch(`/api/v1/showtimes/${id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ endsAt: '2026-12-27T11:00:00+07:00' });
  assert.equal(shortEnd.status, 422);
  assert.equal(shortEnd.body.error.code, 'VALIDATION_ERROR');

  const shortStart = await request(app)
    .patch(`/api/v1/showtimes/${id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ startsAt: '2026-12-27T10:30:00+07:00' });
  assert.equal(shortStart.status, 422);
  assert.equal(shortStart.body.error.code, 'VALIDATION_ERROR');

  const validExtend = await request(app)
    .patch(`/api/v1/showtimes/${id}`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ endsAt: '2026-12-27T12:30:00+07:00' });
  assert.equal(validExtend.status, 200);
});

test('manager scope returns uniform 404 NOT_FOUND for inactive foreign screen on POST and PATCH', async () => {
  const [foreignCinema] = await db('cinemas')
    .insert({
      name: 'Rạp ngoài phạm vi',
      slug: 'rap-ngoai-pham-vi-inactive',
      address: '999 Đường Khác',
      city: 'Ha Noi',
      is_active: true,
    })
    .returning('id');
  const [foreignInactiveScreen] = await db('screens')
    .insert({ cinema_id: foreignCinema.id, name: 'Phòng ẩn rạp khác', is_active: false })
    .returning('id');
  const [ownInactiveScreen] = await db('screens')
    .insert({ cinema_id: cinemaId, name: 'Phòng ẩn rạp mình', is_active: false })
    .returning('id');

  const managerToken = await signAccessToken({
    userId: randomUUID(),
    role: 'manager',
    cinemaIds: [cinemaId],
  });

  const ownShowtime = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      movieId,
      screenId,
      format: '2D',
      startsAt: '2026-12-28T10:00:00+07:00',
      endsAt: '2026-12-28T12:00:00+07:00',
    });
  assert.equal(ownShowtime.status, 201);

  const postForeignInactive = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      movieId,
      screenId: foreignInactiveScreen.id,
      format: '2D',
      startsAt: '2026-12-28T14:00:00+07:00',
      endsAt: '2026-12-28T16:00:00+07:00',
    });
  assert.equal(postForeignInactive.status, 404);
  assert.equal(postForeignInactive.body.error.code, 'NOT_FOUND');

  const patchForeignInactive = await request(app)
    .patch(`/api/v1/showtimes/${ownShowtime.body.data.id}`)
    .set('Authorization', `Bearer ${managerToken}`)
    .send({ screenId: foreignInactiveScreen.id });
  assert.equal(patchForeignInactive.status, 404);
  assert.equal(patchForeignInactive.body.error.code, 'NOT_FOUND');

  const postOwnInactive = await request(app)
    .post('/api/v1/showtimes')
    .set('Authorization', `Bearer ${managerToken}`)
    .send({
      movieId,
      screenId: ownInactiveScreen.id,
      format: '2D',
      startsAt: '2026-12-28T14:00:00+07:00',
      endsAt: '2026-12-28T16:00:00+07:00',
    });
  assert.equal(postOwnInactive.status, 404);
  assert.equal(postOwnInactive.body.error.code, 'SCREEN_NOT_FOUND');
});

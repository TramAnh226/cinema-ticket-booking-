import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createSeatModel } from '../src/models/seat.model.js';

const connection = process.env.SEAT_TEST_DATABASE_URL;

if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error(
    'Set SEAT_TEST_DATABASE_URL to a dedicated database ending in _test',
  );
}

const schema = `seat_test_${randomUUID().replaceAll('-', '')}`;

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
  '202612070001_create_users.js',
  '202612080001_create_movie_catalog.js',
  '202612090001_create_cinemas.js',
  '202612090002_create_screens.js',
  '202612090003_create_seats.js',
  '202612090007_create_showtimes.js',
  '202612090008_create_seat_holds.js',
  '202612090009_create_bookings.js',
  '202612090010_create_booking_seats.js',
];

const app = createApp({
  seatModel: createSeatModel(db),
});

let showtimeId;
let screenId;
let seatIds;

async function insertShowtime() {
  const [showtime] = await db('showtimes')
    .insert({
      movie_id: await getMovieId(),
      screen_id: screenId,
      format: '2D',
      starts_at: '2026-12-20T10:00:00+07:00',
      ends_at: '2026-12-20T12:00:00+07:00',
      status: 'on_sale',
    })
    .returning('id');

  return showtime.id;
}

let movieId;

async function getMovieId() {
  return movieId;
}

async function insertBooking(seatId, status) {
  const [booking] = await db('bookings')
    .insert({
      booking_code: `T-${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      showtime_id: showtimeId,
      guest_name: 'Integration Test',
      guest_email: 'seat-test@example.com',
      status,
      total_amount: 100000,
    })
    .returning('id');

  await db('booking_seats').insert({
    booking_id: booking.id,
    showtime_id: showtimeId,
    seat_id: seatId,
    seat_price: 100000,
  });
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
  await db('booking_seats').delete();
  await db('bookings').delete();
  await db('seat_holds').delete();
  await db('showtimes').delete();
  await db('seats').delete();
  await db('screens').delete();
  await db('movies').delete();
  await db('cinemas').delete();

  const [cinema] = await db('cinemas')
    .insert({
      name: 'Rạp seat integration test',
      slug: 'rap-seat-integration-test',
      address: '123 Đường Test',
      city: 'Ho Chi Minh',
      is_active: true,
    })
    .returning('id');

  const [screen] = await db('screens')
    .insert({
      cinema_id: cinema.id,
      name: 'Phòng 1',
      is_active: true,
    })
    .returning('id');

  screenId = screen.id;

  const [movie] = await db('movies')
    .insert({
      title: 'Phim seat integration test',
      slug: 'phim-seat-integration-test',
      duration_minutes: 120,
      status: 'now_showing',
      age_rating: 'T13',
    })
    .returning('id');

  movieId = movie.id;
  showtimeId = await insertShowtime();

  const seats = [];

  for (let i = 1; i <= 8; i += 1) {
    seats.push({
      screen_id: screenId,
      row_label: 'A',
      col_number: i,
      seat_type: i === 5 ? 'vip' : 'normal',
      is_active: i !== 8,
    });
  }

  seatIds = await db('seats')
    .insert(seats)
    .returning(['id', 'col_number']);

  seatIds.sort((a, b) => a.col_number - b.col_number);
  seatIds = seatIds.map((seat) => seat.id);

  // Seat 2: active hold.
  await db('seat_holds').insert({
    showtime_id: showtimeId,
    seat_id: seatIds[1],
    hold_token_hash: randomUUID(),
    expires_at: new Date(Date.now() + 5 * 60 * 1000),
  });

  // Seat 3: expired hold.
  await db('seat_holds').insert({
    showtime_id: showtimeId,
    seat_id: seatIds[2],
    hold_token_hash: randomUUID(),
    expires_at: new Date(Date.now() - 5 * 60 * 1000),
  });

  // Seat 4: pending payment and active hold.
  // Booking must take priority over hold.
  await db('seat_holds').insert({
    showtime_id: showtimeId,
    seat_id: seatIds[3],
    hold_token_hash: randomUUID(),
    expires_at: new Date(Date.now() + 5 * 60 * 1000),
  });
  await insertBooking(seatIds[3], 'pending_payment');

  // Seat 5: confirmed booking.
  await insertBooking(seatIds[4], 'confirmed');

  // Seat 6: cancelled booking should not occupy the seat.
  await insertBooking(seatIds[5], 'cancelled');

  // Seat 7: expired booking should not occupy the seat.
  await insertBooking(seatIds[6], 'expired');
});

test('returns correct seat statuses from PostgreSQL', async () => {
  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 7);

  const statuses = response.body.data.map((seat) => ({
    col_number: seat.col_number,
    status: seat.status,
  }));

  assert.deepEqual(statuses, [
    { col_number: 1, status: 'available' },
    { col_number: 2, status: 'held' },
    { col_number: 3, status: 'available' },
    { col_number: 4, status: 'booked' },
    { col_number: 5, status: 'booked' },
    { col_number: 6, status: 'available' },
    { col_number: 7, status: 'available' },
  ]);

  assert.equal(response.body.data[1].expires_at !== null, true);
  assert.equal(response.body.data[0].expires_at, null);
});

test('excludes inactive seats', async () => {
  await db('seats')
    .where({ id: seatIds[0] })
    .update({ is_active: false });

  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.length, 6);
  assert.equal(
    response.body.data.some((seat) => seat.id === seatIds[0]),
    false,
  );
});

test('returns an empty array when the screen has no active seats', async () => {
  await db('seats')
    .where({ screen_id: screenId })
    .update({ is_active: false });

  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, []);
});

test('returns 404 when the showtime does not exist', async () => {
  const response = await request(app)
    .get(`/api/v1/showtimes/${randomUUID()}/seats`);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'SHOWTIME_NOT_FOUND');
});
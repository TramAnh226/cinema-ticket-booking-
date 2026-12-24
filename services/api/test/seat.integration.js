import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createSeatModel } from '../src/models/seat.model.js';
import { generateOpaqueToken, hashToken } from '../src/services/token.service.js';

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
  '202612090005_create_combos.js',
  '202612090007_create_showtimes.js',
  '202612090008_create_seat_holds.js',
  '202612090009_create_bookings.js',
  '202612090010_create_booking_seats.js',
  '202612090011_create_booking_combos.js',
  '202612160001_align_hold_booking_schema_v22.js',
  '202612240001_add_dashboard_query_indexes.js',
];

const app = createApp({
  seatModel: createSeatModel(db),
});

let showtimeId;
let cinemaId;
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
    active: !['cancelled', 'expired'].includes(status),
  });
}

async function insertHold(seatId, expiresAt) {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtimeId,
      guest_token_hash: hashToken(generateOpaqueToken()),
      status: 'active',
      expires_at: expiresAt,
    })
    .returning('id');

  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtimeId,
    seat_id: seatId,
  });

  return hold.id;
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
  await db('seat_hold_items').delete();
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

  cinemaId = cinema.id;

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
  await insertHold(
    seatIds[1],
    new Date(Date.now() + 5 * 60 * 1000),
  );

  // Seat 3: expired hold.
  await insertHold(
    seatIds[2],
    new Date(Date.now() - 5 * 60 * 1000),
  );

  // Seat 4: pending payment and active hold.
  // Booking must take priority over hold.
  await insertHold(
    seatIds[3],
    new Date(Date.now() + 5 * 60 * 1000),
  );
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
    colNumber: seat.colNumber,
    status: seat.status,
  }));

  assert.deepEqual(statuses, [
    { colNumber: 1, status: 'available' },
    { colNumber: 2, status: 'held' },
    { colNumber: 3, status: 'available' },
    { colNumber: 4, status: 'booked' },
    { colNumber: 5, status: 'booked' },
    { colNumber: 6, status: 'available' },
    { colNumber: 7, status: 'available' },
  ]);

  assert.equal(response.body.data[1].expiresAt !== null, true);
  assert.equal(response.body.data[0].expiresAt, null);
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

test('returns 404 when the screen is inactive', async () => {
  await db('screens')
    .where({ id: screenId })
    .update({ is_active: false });

  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'SHOWTIME_NOT_FOUND');
});

test('returns 404 when the cinema is inactive', async () => {
  await db('cinemas')
    .where({ id: cinemaId })
    .update({ is_active: false });

  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'SHOWTIME_NOT_FOUND');
});

test('returns 404 when the showtime does not exist', async () => {
  const response = await request(app)
    .get(`/api/v1/showtimes/${randomUUID()}/seats`);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'SHOWTIME_NOT_FOUND');
});

test('returns 404 when the showtime is still scheduled (not public)', async () => {
  await db('showtimes')
    .where({ id: showtimeId })
    .update({ status: 'scheduled' });

  const response = await request(app)
    .get(`/api/v1/showtimes/${showtimeId}/seats`);

  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'SHOWTIME_NOT_FOUND');
});

test('responds under 100ms median on a 120-seat hall with active holds and bookings in PostgreSQL', async () => {
  const [perfScreen] = await db('screens')
    .insert({
      cinema_id: cinemaId,
      name: 'Phòng Perf 120 ghế',
      is_active: true,
    })
    .returning('id');

  const [perfShowtime] = await db('showtimes')
    .insert({
      movie_id: movieId,
      screen_id: perfScreen.id,
      format: '2D',
      starts_at: '2026-12-25T18:00:00+07:00',
      ends_at: '2026-12-25T20:00:00+07:00',
      status: 'on_sale',
    })
    .returning('id');

  const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
  const hallSeats = [];
  for (const rowLabel of rows) {
    for (let col = 1; col <= 12; col += 1) {
      hallSeats.push({
        screen_id: perfScreen.id,
        row_label: rowLabel,
        col_number: col,
        seat_type: rowLabel === 'J' ? 'couple' : rowLabel >= 'E' ? 'vip' : 'normal',
        is_active: true,
      });
    }
  }

  const insertedSeats = await db('seats').insert(hallSeats).returning('id');
  const insertedIds = insertedSeats.map((s) => s.id);

  // Seed 20 actively held seats
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: perfShowtime.id,
      guest_token_hash: hashToken(generateOpaqueToken()),
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('id');

  await db('seat_hold_items').insert(
    insertedIds.slice(0, 20).map((seatId) => ({
      hold_id: hold.id,
      showtime_id: perfShowtime.id,
      seat_id: seatId,
    })),
  );

  // Seed 30 actively booked seats
  const [booking] = await db('bookings')
    .insert({
      booking_code: `PERF${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`,
      showtime_id: perfShowtime.id,
      guest_name: 'Perf Test',
      guest_email: 'perf@example.com',
      status: 'confirmed',
      total_amount: 2250000,
    })
    .returning('id');

  await db('booking_seats').insert(
    insertedIds.slice(20, 50).map((seatId) => ({
      booking_id: booking.id,
      showtime_id: perfShowtime.id,
      seat_id: seatId,
      seat_price: 75000,
      active: true,
    })),
  );

  // Warm up connection pool & query plan
  for (let i = 0; i < 2; i += 1) {
    const warm = await request(app).get(`/api/v1/showtimes/${perfShowtime.id}/seats`);
    assert.equal(warm.status, 200);
    assert.equal(warm.body.data.length, 120);
  }

  const durationsMs = [];
  for (let i = 0; i < 10; i += 1) {
    const start = performance.now();
    const res = await request(app).get(`/api/v1/showtimes/${perfShowtime.id}/seats`);
    const elapsed = performance.now() - start;

    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 120);
    durationsMs.push(elapsed);
  }

  durationsMs.sort((a, b) => a - b);
  const medianMs = durationsMs[Math.floor(durationsMs.length / 2)];
  assert.ok(
    medianMs < 100,
    `Expected median seat-status latency < 100ms, got ${medianMs.toFixed(2)}ms (samples: ${durationsMs.map((d) => d.toFixed(1)).join(', ')})`,
  );
});
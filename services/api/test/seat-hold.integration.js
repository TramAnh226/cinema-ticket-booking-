// SEAT_HOLD_TEST_DATABASE_URL=..._test npm test -w @cinema/api -- --config vitest.seat-hold.config.js
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { createSeatHoldService } from '../src/services/seat-hold.service.js';
import { hashToken } from '../src/services/token.service.js';

const connection = process.env.SEAT_HOLD_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Set SEAT_HOLD_TEST_DATABASE_URL to a dedicated database ending in _test');
}
const schema = 'hold_test_' + randomUUID().replaceAll('-', '');
const db = knex({
  client: 'pg',
  connection,
  searchPath: [schema],
  pool: { min: 0, max: 4 },
  migrations: {
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});
const service = createSeatHoldService(db);
const guest = () => ({ type: 'guest', tokenHash: hashToken(randomUUID()) });
const create = (owner, showtimeId, seatIds, record = vi.fn()) =>
  service.createHold(owner, { showtimeId, seatIds }, { record });
let customer, first, second, seats;

beforeAll(async () => {
  await db.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  const [user] = await db('users')
    .insert({ full_name: 'Test', email: 'hold@example.com', password_hash: 'test' })
    .returning('id');
  customer = { type: 'customer', userId: user.id };
  const [cinema] = await db('cinemas')
    .insert({ name: 'Test', slug: 'test', address: 'Test', city: 'HCM' })
    .returning('id');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Test' })
    .returning('id');
  const [movie] = await db('movies')
    .insert({
      title: 'Test',
      slug: 'test',
      duration_minutes: 90,
      status: 'now_showing',
      age_rating: 'T13',
    })
    .returning('id');
  const shows = await db('showtimes')
    .insert(
      [1, 2].map((days) => ({
        movie_id: movie.id,
        screen_id: screen.id,
        format: '2D',
        status: 'on_sale',
        starts_at: db.raw("now() + ? * interval '1 day'", [days]),
        ends_at: db.raw("now() + ? * interval '1 day' + interval '2 hours'", [days]),
      })),
    )
    .returning('id');
  [first, second] = shows.map((s) => s.id);
  const row = await db('seats')
    .insert(
      [1, 2, 3, 4, 5, 6].map((col) => ({
        screen_id: screen.id,
        row_label: 'A',
        col_number: col,
        seat_type: 'normal',
        is_active: col !== 4,
      })),
    )
    .returning(['id', 'col_number']);
  seats = row.sort((a, b) => a.col_number - b.col_number).map((s) => s.id);
});

afterAll(async () => {
  try {
    await db.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await db.destroy();
  }
});

beforeEach(async () => {
  await db('booking_seats').del();
  await db('seat_hold_items').del();
  await db('seat_holds').del();
  await db('bookings').del();
});

test('records the full 10-minute hold in the same transaction and only its owner can release it', async () => {
  const ids = seats.slice(4);
  const record = vi.fn(async (trx, response) => {
    expect(await trx('seat_hold_items').where({ hold_id: response.body.data.holdId })).toHaveLength(
      2,
    );
  });
  const response = await create(customer, first, ids, record);
  const { holdId, expiresAt } = response.body.data;
  expect(response).toMatchObject({
    status: 201,
    body: { data: { showtimeId: first, seatIds: ids } },
    headers: { Location: `/api/v1/seat-holds/${holdId}`, 'Cache-Control': 'no-store' },
  });
  expect(record).toHaveBeenCalledWith(expect.anything(), response);
  const hold = await db('seat_holds').where({ id: holdId }).first();
  expect(Date.parse(expiresAt) - hold.created_at.getTime()).toBe(600000);
  await expect(service.releaseHold(guest(), holdId)).rejects.toMatchObject({
    code: 'HOLD_NOT_FOUND',
  });
  await service.releaseHold(customer, holdId);
  expect(await db('seat_hold_items')).toHaveLength(0);
  await expect(service.releaseHold(customer, holdId)).rejects.toMatchObject({
    code: 'HOLD_NOT_FOUND',
  });
});

test('two owners racing for the same block leave only one complete hold', async () => {
  const results = await Promise.allSettled(
    [customer, guest()].map((owner) => create(owner, first, seats.slice(4))),
  );
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({
    statusCode: 409,
    code: 'SEAT_TAKEN',
  });
  expect(await db('seat_hold_items')).toHaveLength(2);
});

test('one guest racing across showtimes gets the winning hold in the conflict details', async () => {
  const owner = guest();
  const results = await Promise.allSettled(
    [first, second].map((id) => create(owner, id, [seats[0]])),
  );
  const winner = results.find((r) => r.status === 'fulfilled').value.body.data;
  expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({
    code: 'ACTIVE_HOLD_EXISTS',
    details: { holdId: winner.holdId, expiresAt: winner.expiresAt },
  });
  expect(await db('seat_holds')).toHaveLength(1);
});

test('cleans both the previous showtime and expired seats before holding again', async () => {
  await create(customer, first, [seats[0]]);
  const old = await create(guest(), second, seats.slice(4));
  await db('seat_holds').update({ expires_at: db.raw("now() - interval '1 second'") });
  await create(customer, second, seats.slice(4));
  expect(await db('seat_holds').where({ status: 'expired' })).toHaveLength(2);
  expect(await db('seat_hold_items').where({ hold_id: old.body.data.holdId })).toHaveLength(0);
});

test('release accepts expired holds but never releases a consumed hold', async () => {
  const {
    body: {
      data: { holdId },
    },
  } = await create(customer, first, [seats[0]]);
  await db('seat_holds').where({ id: holdId }).update({ expires_at: db.fn.now() });
  await service.releaseHold(customer, holdId);
  await service.releaseHold(customer, holdId);
  expect(await db('seat_holds').first('status')).toEqual({ status: 'expired' });
  await db('seat_holds').where({ id: holdId }).update({ status: 'consumed' });
  await expect(service.releaseHold(customer, holdId)).rejects.toMatchObject({
    code: 'HOLD_NOT_FOUND',
  });
});

test('rejects disabled seats and detects an orphan next to the gap', async () => {
  await expect(create(customer, first, [seats[0], seats[3]])).rejects.toMatchObject({
    code: 'SEAT_NOT_FOUND',
  });
  await expect(create(customer, first, seats.slice(0, 2))).rejects.toMatchObject({
    code: 'LONE_SEAT_VIOLATION',
    details: { row: 'A', orphanCol: 3 },
  });
  expect(await db('seat_holds')).toHaveLength(0);
});

test('one booked seat blocks the whole selection only while booking_seats.active', async () => {
  const [booking] = await db('bookings')
    .insert({
      user_id: customer.userId,
      showtime_id: first,
      booking_code: 'TEST0001',
      total_amount: 90000,
    })
    .returning('id');
  await db('booking_seats').insert({
    booking_id: booking.id,
    showtime_id: first,
    seat_id: seats[5],
    seat_price: 90000,
    active: true,
  });
  await expect(create(customer, first, seats.slice(4))).rejects.toMatchObject({
    code: 'SEAT_TAKEN',
  });
  expect(await db('seat_hold_items')).toHaveLength(0);
  await db('booking_seats').where({ booking_id: booking.id }).update({ active: false });
  await create(customer, first, seats.slice(4));
});

test('losing the idempotency lock rolls back both hold and items', async () => {
  const record = vi.fn().mockRejectedValue(new Error('lost lock'));
  await expect(create(customer, first, seats.slice(4), record)).rejects.toThrow('lost lock');
  expect(await db('seat_holds')).toHaveLength(0);
  expect(await db('seat_hold_items')).toHaveLength(0);
});

test('rejects a started showtime even if the status is still on_sale', async () => {
  const [started] = await db('showtimes')
    .where({ id: first })
    .select('movie_id', 'screen_id', 'format', 'status');
  const [showtime] = await db('showtimes')
    .insert({
      ...started,
      starts_at: db.raw("now() - interval '1 minute'"),
      ends_at: db.raw("now() + interval '1 hour'"),
    })
    .returning('id');
  await expect(create(customer, showtime.id, [seats[0]])).rejects.toMatchObject({
    statusCode: 409,
    code: 'SHOWTIME_NOT_ON_SALE',
  });
});

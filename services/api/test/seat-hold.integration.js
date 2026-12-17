// npm run test:seat-hold:db -w @cinema/api
import { randomUUID } from 'node:crypto';
import { beforeAll, expect, test, vi } from 'vitest';
import { createSeatHoldService } from '../src/services/seat-hold.service.js';
import { hashToken } from '../src/services/token.service.js';
import { seedSeatHoldDatabase, useSeatHoldDatabase } from './seat-hold.fixture.js';

const db = useSeatHoldDatabase();
const service = createSeatHoldService(db);
const guest = () => ({ type: 'guest', tokenHash: hashToken(randomUUID()) });
const create = (owner, showtimeId, seatIds, record = vi.fn()) =>
  service.createHold(owner, { showtimeId, seatIds }, { record });
let customer, first, second, seats;

beforeAll(async () => {
  ({ customer, first, second, seats } = await seedSeatHoldDatabase(db));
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
  const [hold] = await db('seat_holds')
    .insert({
      user_id: customer.userId,
      showtime_id: first,
      status: 'consumed',
      expires_at: db.fn.now(),
    })
    .returning('id');
  const [booking] = await db('bookings')
    .insert({
      hold_id: hold.id,
      user_id: customer.userId,
      showtime_id: first,
      booking_code: 'TEST0001',
      total_amount: 90000,
    })
    .returning('id');
  await db('seat_holds').where({ id: hold.id }).update({ booking_id: booking.id });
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

test('active hold is private, transfer and retry preserve the seats and deadline', async () => {
  const owner = guest();
  const orderedIds = seats.slice(0, 3);
  const record = vi.fn(async (_trx, response) => {
    expect(response.body.data.seatIds).toEqual(orderedIds);
  });
  const {
    body: { data },
  } = await create(owner, first, [seats[2], seats[0], seats[1]], record);
  expect(record).toHaveBeenCalledOnce();
  expect(data.seatIds).toEqual(orderedIds);
  const expected = { status: 200, headers: { 'Cache-Control': 'no-store' }, body: { data } };
  expect(await service.getActiveHold(owner)).toEqual(expected);
  expect((await service.getActiveHold(customer)).body.data).toBeNull();
  await expect(service.transferHold(customer, guest(), data.holdId)).rejects.toMatchObject({
    statusCode: 404,
    code: 'HOLD_NOT_FOUND',
  });
  expect(await service.transferHold(customer, owner, data.holdId)).toEqual(expected);
  expect(await service.transferHold(customer, owner, data.holdId)).toEqual(expected);
  expect((await service.getActiveHold(owner)).body.data).toBeNull();
  expect(await service.getActiveHold(customer)).toEqual(expected);
  expect(await db('seat_holds').first('user_id', 'guest_token_hash')).toEqual({
    user_id: customer.userId,
    guest_token_hash: null,
  });
  await service.releaseHold(customer, data.holdId);
  expect((await service.getActiveHold(customer)).body.data).toBeNull();
  await expect(service.transferHold(customer, owner, data.holdId)).rejects.toMatchObject({
    code: 'HOLD_NOT_FOUND',
  });
});

test('a live customer hold blocks transfer, an expired one on another showtime is cleaned up', async () => {
  const owner = guest();
  const old = (await create(customer, second, [seats[0]])).body.data;
  const next = (await create(owner, first, [seats[0]])).body.data;
  await expect(service.transferHold(customer, owner, next.holdId)).rejects.toMatchObject({
    statusCode: 409,
    code: 'ACTIVE_HOLD_EXISTS',
    details: { holdId: old.holdId },
  });
  expect((await service.getActiveHold(customer)).body.data).toEqual(old);
  expect((await service.getActiveHold(owner)).body.data).toEqual(next);
  await db('seat_holds').where({ id: old.holdId }).update({ expires_at: db.fn.now() });
  expect((await service.transferHold(customer, owner, next.holdId)).body.data).toEqual(next);
  expect(await db('seat_hold_items').where({ hold_id: old.holdId })).toHaveLength(0);
});

test('expiry is private and GET does not clean up or extend the hold', async () => {
  const owner = guest();
  const { holdId } = (await create(owner, first, [seats[0]])).body.data;
  await db('seat_holds').where({ id: holdId }).update({ expires_at: db.fn.now() });
  expect((await service.getActiveHold(owner)).body.data).toBeNull();
  expect((await db('seat_holds').first()).status).toBe('active');
  await expect(service.transferHold(customer, guest(), holdId)).rejects.toMatchObject({
    code: 'HOLD_NOT_FOUND',
  });
  await expect(service.transferHold(customer, owner, holdId)).rejects.toMatchObject({
    statusCode: 409,
    code: 'HOLD_EXPIRED',
  });
  await service.releaseHold(owner, holdId);
  await expect(service.transferHold(customer, owner, holdId)).rejects.toMatchObject({
    code: 'HOLD_EXPIRED',
  });
});

test('two concurrent transfers to one customer keep the losing guest hold intact', async () => {
  const owners = [guest(), guest()];
  const holds = await Promise.all(
    owners.map(async (owner, i) => (await create(owner, [first, second][i], [seats[0]])).body.data),
  );
  const results = await Promise.allSettled(
    owners.map((owner, i) => service.transferHold(customer, owner, holds[i].holdId)),
  );
  const loser = results.findIndex((r) => r.status === 'rejected');
  expect(results[loser]?.reason).toMatchObject({ code: 'ACTIVE_HOLD_EXISTS' });
  expect((await service.getActiveHold(owners[loser])).body.data).toEqual(holds[loser]);
  expect((await service.getActiveHold(customer)).body.data).toEqual(holds[1 - loser]);
});

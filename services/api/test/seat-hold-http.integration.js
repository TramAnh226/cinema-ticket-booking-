import '../src/openapi/extendZod.js';
import { randomUUID } from 'node:crypto';
import { MAX_SEATS_PER_BOOKING, ROLES } from '@cinema/shared';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createApp } from '../src/app.js';
import { createKnexAuthModel } from '../src/models/auth.model.js';
import { createKnexGuestSessionModel } from '../src/models/guestSession.model.js';
import { createKnexIdempotencyModel } from '../src/models/idempotency.model.js';
import { createSeatHoldService } from '../src/services/seat-hold.service.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';
import { seedSeatHoldDatabase, useSeatHoldDatabase } from './seat-hold.fixture.js';

const db = useSeatHoldDatabase();
const duplicateId = 'a1254d8e-4433-45f8-aaa8-d52a91ff1001';
const path = '/api/v1/seat-holds';
const authModel = createKnexAuthModel(db);
let api, customer, staff, seats, payload, secondShowtimeId;

async function bearer(userId, role, tokenVersion = 0) {
  return { Authorization: 'Bearer ' + (await signAccessToken({ userId, role, tokenVersion })) };
}

async function createUser(role) {
  const [user] = await db('users')
    .insert({
      full_name: 'Test',
      email: randomUUID() + '@example.com',
      password_hash: 'test',
      role,
    })
    .returning('id');
  return { id: user.id, headers: await bearer(user.id, role) };
}

beforeAll(async () => {
  const fixture = await seedSeatHoldDatabase(db);
  seats = fixture.seats;
  payload = { showtimeId: fixture.first, seatIds: [seats[2], seats[0], seats[1]] };
  secondShowtimeId = fixture.second;
  customer = await bearer(fixture.customer.userId, ROLES.CUSTOMER);
  staff = (await createUser(ROLES.STAFF)).headers;
});

beforeEach(async () => {
  await db('idempotency_keys').del();
  await db('guest_sessions').del();
  // Isolate route limiters while keeping authentication and idempotency on the same test schema.
  api = request(
    createApp({
      authModel,
      seatHoldService: createSeatHoldService(db),
      guestSessionModel: createKnexGuestSessionModel(db),
      idempotencyModel: createKnexIdempotencyModel(db),
    }),
  );
});

async function guestSession() {
  const { body } = await api.post('/api/v1/guest-sessions').expect(201);
  return { 'X-Guest-Token': body.data.guestToken };
}

async function setRemainingMinutes(guest, minutes) {
  const tokenHash = hashToken(guest['X-Guest-Token']);
  const updated = await db('guest_sessions')
    .where({ token_hash: tokenHash })
    .update({ expires_at: new Date(Date.now() + minutes * 60_000) });
  expect(updated).toBe(1);
}

const post = (owner, key = randomUUID(), body = payload) =>
  api.post(path).set(owner).set('Idempotency-Key', key).send(body);
const active = (owner) => api.get(`${path}/active`).set(owner);
const transfer = (holdId, headers) => api.put(`${path}/${holdId}/owner`).set(headers);
const record = (key) => db('idempotency_keys').where({ idempotency_key: key }).first();

describe('Seat Hold authorization', () => {
  test.each(['deactivation', 'password change'])(
    'rejects a previously valid JWT after %s',
    async (reason) => {
      const { id, headers } = await createUser(ROLES.CUSTOMER);
      const key = randomUUID();
      const held = await post(headers, key).expect(201);
      const guest = await guestSession();
      const guestHold = await post(guest, randomUUID(), {
        ...payload,
        showtimeId: secondShowtimeId,
      }).expect(201);

      if (reason === 'deactivation') {
        await db('users').where({ id }).update({ is_active: false });
      } else {
        await authModel.changePasswordAndRevokeAll({ userId: id, passwordHash: 'updated' });
      }

      const newKey = randomUUID();
      for (const send of [
        () => post(headers, key),
        () => post(headers, newKey),
        () => active(headers),
        () => api.delete(held.headers.location).set(headers),
        () => transfer(guestHold.body.data.holdId, { ...guest, ...headers }),
      ]) {
        const denied = await send().expect(401);
        expect(denied.body.error.code).toBe('UNAUTHORIZED');
      }

      expect(await record(newKey)).toBeUndefined();
      expect((await record(key)).response_body).toEqual(held.body);
      expect((await active(guest).expect(200)).body).toEqual(guestHold.body);
      if (reason === 'deactivation') {
        await db('users').where({ id }).update({ is_active: true });
      }
      const version = reason === 'password change' ? 1 : 0;
      const current = await bearer(id, ROLES.CUSTOMER, version);
      expect((await active(current).expect(200)).body).toEqual(held.body);
    },
  );

  test.each([ROLES.MANAGER, ROLES.ADMIN])(
    'rejects %s on create, read and release',
    async (role) => {
      const { headers } = await createUser(role);
      const held = await post(customer).expect(201);
      const key = randomUUID();
      for (const send of [
        () => post(headers, key),
        () => active(headers),
        () => api.delete(held.headers.location).set(headers),
      ]) {
        const denied = await send().expect(403);
        expect(denied.body.error.code).toBe('FORBIDDEN');
      }
      expect(await record(key)).toBeUndefined();
      expect((await active(customer).expect(200)).body).toEqual(held.body);
    },
  );
});

describe('POST /seat-holds', () => {
  test('records the ordered seats, status and headers under the customer key', async () => {
    const key = randomUUID();
    const { body, headers } = await post(customer, key).expect(201);
    const location = `${path}/${body.data.holdId}`;
    expect(headers.location).toBe(location);
    expect(headers['cache-control']).toBe('no-store');
    expect(body.data).toMatchObject({ showtimeId: payload.showtimeId, seatIds: seats.slice(0, 3) });
    expect(await record(key)).toMatchObject({
      status: 'completed',
      operation: 'POST /api/v1/seat-holds',
      response_status: 201,
      response_body: body,
      response_headers: { Location: location, 'Cache-Control': 'no-store' },
    });
  });

  test('replays a normalized UUID after release without recreating the hold', async () => {
    const key = randomUUID();
    const input = { ...payload, showtimeId: payload.showtimeId.toUpperCase() };
    const created = await post(customer, key, input).expect(201);
    await api.delete(created.headers.location).set(customer).expect(204);
    const replay = await post(customer, key).expect(201);
    expect(replay.body).toEqual(created.body);
    expect(replay.headers.location).toBe(created.headers.location);
    expect(replay.headers['cache-control']).toBe('no-store');
    expect((await active(customer).expect(200)).body).toEqual({ data: null });
    expect(await db('seat_holds')).toHaveLength(1);
  });

  test('rejects a different body without overwriting the first result', async () => {
    const key = randomUUID();
    const created = await post(customer, key).expect(201);
    const changed = await post(customer, key, { ...payload, seatIds: seats.slice(4) }).expect(422);
    expect(changed.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect((await record(key)).response_body).toEqual(created.body);
  });

  test.each([
    ['invalid UUID', ['bad'], 'VALIDATION_ERROR'],
    ['empty list', [], 'INVALID_SEAT_SELECTION'],
    ['duplicate UUID', [duplicateId, duplicateId.toUpperCase()], 'INVALID_SEAT_SELECTION'],
    [
      'too many seats, including invalid IDs',
      Array(MAX_SEATS_PER_BOOKING + 1).fill('bad'),
      'SEAT_LIMIT_EXCEEDED',
    ],
  ])('rejects %s before acquiring a key', async (_, seatIds, code) => {
    const key = randomUUID();
    const res = await post(customer, key, { ...payload, seatIds }).expect(422);
    expect(res.body.error.code).toBe(code);
    expect(Object.keys(res.body.error.details.fieldErrors)).not.toHaveLength(0);
    expect(await record(key)).toBeUndefined();
    expect(await db('seat_holds')).toHaveLength(0);
  });

  test('replays a 409 even after the competing hold is released', async () => {
    const guest = await guestSession();
    const created = await post(customer).expect(201);
    const key = randomUUID();
    const conflict = await post(guest, key).expect(409);
    expect(conflict.body.error.code).toBe('SEAT_TAKEN');
    expect(await record(key)).toMatchObject({
      owner_key: 'guest:' + hashToken(guest['X-Guest-Token']),
      status: 'completed',
      operation: 'POST /api/v1/seat-holds',
      response_status: 409,
      response_body: conflict.body,
    });
    await api.delete(created.headers.location).set(customer).expect(204);
    expect((await post(guest, key).expect(409)).body).toEqual(conflict.body);
    await post(guest).expect(201);
  });

  test('persists and replays the business 422 for an orphan seat', async () => {
    const key = randomUUID();
    const input = { ...payload, seatIds: seats.slice(0, 2) };
    const rejected = await post(customer, key, input).expect(422);
    expect(rejected.body.error.code).toBe('LONE_SEAT_VIOLATION');
    expect(await record(key)).toMatchObject({
      status: 'completed',
      operation: 'POST /api/v1/seat-holds',
      response_status: 422,
      response_body: rejected.body,
    });
    expect((await post(customer, key, input).expect(422)).body).toEqual(rejected.body);
  });
});

describe('Guest lifetime and idempotency', () => {
  let guest, key, created;

  beforeEach(async () => {
    guest = await guestSession();
    key = randomUUID();
    created = await post(guest, key).expect(201);
  });

  test('under ten minutes, the original key replays the same hold and deadline', async () => {
    await setRemainingMinutes(guest, 5);
    const replay = await post(guest, key).expect(201);
    expect(replay.body).toEqual(created.body);
    const holds = await db('seat_holds').select('id', 'expires_at');
    expect(holds).toHaveLength(1);
    expect(holds[0].id).toBe(created.body.data.holdId);
    expect(holds[0].expires_at.toISOString()).toBe(created.body.data.expiresAt);
  });

  test('under ten minutes, a new key returns 401 and leaves no processing record', async () => {
    await setRemainingMinutes(guest, 5);
    const newKey = randomUUID();
    const denied = await post(guest, newKey).expect(401);
    expect(denied.body.error.code).toBe('GUEST_TOKEN_EXPIRED');
    expect(await record(newKey)).toBeUndefined();
    expect((await record(key)).response_body).toEqual(created.body);
    expect(await db('seat_holds')).toHaveLength(1);
  });

  test('an expired token cannot replay even a completed key', async () => {
    await setRemainingMinutes(guest, -1);
    const denied = await post(guest, key).expect(401);
    expect(denied.body.error.code).toBe('GUEST_TOKEN_EXPIRED');
    expect((await record(key)).response_body).toEqual(created.body);
  });
});

describe('DELETE /seat-holds/:id', () => {
  test('releases the entire hold with an empty 204 even for a short-lived guest', async () => {
    const guest = await guestSession();
    const { body } = await post(guest).expect(201);
    await setRemainingMinutes(guest, 5);
    const res = await api
      .delete(`${path}/${body.data.holdId.toUpperCase()}`)
      .set(guest)
      .expect(204);
    expect(res.text).toBe('');
    expect(await db('seat_hold_items').where({ hold_id: body.data.holdId })).toHaveLength(0);
    await post(customer).expect(201);
  });

  test('returns 404 for another owner and keeps the original hold', async () => {
    const { headers, body } = await post(customer).expect(201);
    const res = await api
      .delete(headers.location)
      .set(await guestSession())
      .expect(404);
    expect(res.body.error.code).toBe('HOLD_NOT_FOUND');
    expect((await active(customer).expect(200)).body).toEqual(body);
  });
});

describe('GET /seat-holds/active', () => {
  test('returns only the authenticated hold with no-store', async () => {
    const guest = await guestSession();
    const { body } = await post(guest).expect(201);
    const current = await active(guest).expect(200);
    expect(current.headers['cache-control']).toBe('no-store');
    expect(current.body).toEqual(body);
    expect((await active({ ...guest, ...customer }).expect(200)).body).toEqual({ data: null });
  });

  test('does not fall back to a valid guest session when JWT is invalid', async () => {
    const guest = await guestSession();
    const res = await active({ ...guest, Authorization: 'Bearer invalid' }).expect(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('PUT /seat-holds/:id/owner', () => {
  test('transfers once and preserves the hold on retry', async () => {
    const guest = await guestSession();
    const { body } = await post(guest).expect(201);
    const id = body.data.holdId.toUpperCase();
    const headers = { ...customer, ...guest };
    expect((await transfer(id, headers).expect(200)).body).toEqual(body);
    expect((await transfer(id, headers).expect(200)).body).toEqual(body);
    expect((await active(guest).expect(200)).body).toEqual({ data: null });
    expect((await active(customer).expect(200)).body).toEqual(body);
  });

  test.each([
    ['missing JWT', () => ({}), 401, 'UNAUTHORIZED'],
    ['staff JWT', () => staff, 403, 'FORBIDDEN'],
  ])('rejects %s without changing the guest hold', async (_, auth, status, code) => {
    const guest = await guestSession();
    const { body } = await post(guest).expect(201);
    const headers = { ...guest, ...auth() };
    const denied = await transfer(body.data.holdId, headers).expect(status);
    expect(denied.body.error.code).toBe(code);
    expect((await active(guest).expect(200)).body).toEqual(body);
    expect((await active(customer).expect(200)).body).toEqual({ data: null });
  });
});

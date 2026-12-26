import '../src/openapi/extendZod.js';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAnalyticsModel } from '../src/models/analytics.model.js';
import {
  createBookingModel,
  markBookingPaymentSessionFailed,
} from '../src/models/booking.model.js';
import { createKnexGuestSessionModel } from '../src/models/guestSession.model.js';
import { createKnexIdempotencyModel } from '../src/models/idempotency.model.js';
import {
  createNotificationClient,
  createNotificationIdempotencyKey,
} from '../src/services/notification.client.js';
import { createPaymentIdempotencyKey } from '../src/services/payment.client.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';

async function waitForCondition(predicate, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.ok(predicate(), 'Timed out waiting for background notification condition');
}

const connection = process.env.BOOKING_TEST_DATABASE_URL || process.env.CORE_TEST_DATABASE_URL;

if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error(
    'Set BOOKING_TEST_DATABASE_URL (or CORE_TEST_DATABASE_URL) to a dedicated database ending in _test',
  );
}

const schema = `booking_test_${randomUUID().replaceAll('-', '')}`;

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
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});

const requiredMigrations = [
  '202612070001_create_users.js',
  '202612070002_create_refresh_tokens.js',
  '202612070003_create_cinema_staff_assignments.js',
  '202612080001_create_movie_catalog.js',
  '202612080002_add_movie_search_indexes.js',
  '202612090001_create_cinemas.js',
  '202612090002_create_screens.js',
  '202612090003_create_seats.js',
  '202612090004_create_pricing_rules.js',
  '202612090005_create_combos.js',
  '202612090006_add_cinema_staff_assignments_fk.js',
  '202612090007_create_showtimes.js',
  '202612090008_create_seat_holds.js',
  '202612090009_create_bookings.js',
  '202612090010_create_booking_seats.js',
  '202612090011_create_booking_combos.js',
  '202612090012_create_processed_webhook_events.js',
  '202612100001_alter_money_columns_to_bigint.js',
  '202612150001_create_guest_sessions.js',
  '202612150002_create_idempotency_keys.js',
  '202612160001_align_hold_booking_schema_v22.js',
  '202612160002_align_bookings_v22.js',
  '202612160003_add_booking_payment_and_lifecycle_columns.js',
];

const bookingModel = createBookingModel(db);
const guestSessionModel = createKnexGuestSessionModel(db);
const idempotencyModel = createKnexIdempotencyModel(db);
const paymentCalls = [];
const cancelledEmails = [];
let paymentCounter = 0;

const paymentClient = {
  async createSession({ bookingId, bookingCode, amount, expiresAt, idempotencyKey }) {
    paymentCounter += 1;
    paymentCalls.push({ bookingId, bookingCode, amount, expiresAt, idempotencyKey });
    return {
      sessionId: randomUUID(),
      paymentUrl: `https://payment.example.com/pay/session-${paymentCounter}-${bookingId}-${amount}`,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    };
  },
};

const notificationClient = {
  async sendBookingCancelled(payload) {
    cancelledEmails.push(payload);
    return { sent: true, accepted: true, emailLogId: randomUUID() };
  },
};

const app = createApp({
  bookingModel,
  paymentClient,
  notificationClient,
  guestSessionModel,
  idempotencyModel,
});

let customerUser;
let customerToken;
let showtime;
let seats;
let combo;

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
  paymentCalls.length = 0;
  cancelledEmails.length = 0;
  paymentCounter = 0;

  await db('idempotency_keys').delete();
  await db('guest_sessions').delete();
  await db('booking_combos').delete();
  await db('booking_seats').delete();
  await db('seat_hold_items').delete();
  await db('seat_holds').update({ booking_id: null });
  await db('bookings').delete();
  await db('seat_holds').delete();
  await db('showtimes').delete();
  await db('pricing_rules').delete();
  await db('combos').delete();
  await db('seats').delete();
  await db('screens').delete();
  await db('cinemas').delete();
  await db('movies').delete();
  await db('users').delete();

  [customerUser] = await db('users')
    .insert({
      full_name: 'Nguyễn Customer',
      email: 'customer@example.com',
      phone: '0901112223',
      password_hash: 'hash',
      role: 'customer',
      is_active: true,
    })
    .returning('*');

  customerToken = await signAccessToken({
    userId: customerUser.id,
    role: 'customer',
    cinemaIds: [],
  });

  const [cinema] = await db('cinemas')
    .insert({
      name: 'CineVN Q1',
      slug: 'cinevn-q1',
      address: '123 Lê Lợi',
      city: 'HCM',
      is_active: true,
    })
    .returning('*');

  const [screen] = await db('screens')
    .insert({
      cinema_id: cinema.id,
      name: 'Screen 1',
      is_active: true,
    })
    .returning('*');

  seats = await db('seats')
    .insert([
      { screen_id: screen.id, row_label: 'A', col_number: 1, seat_type: 'normal', is_active: true },
      { screen_id: screen.id, row_label: 'A', col_number: 2, seat_type: 'vip', is_active: true },
    ])
    .returning('*');

  const [movie] = await db('movies')
    .insert({
      title: 'Phim Test Booking',
      slug: 'phim-test-booking',
      duration_minutes: 120,
      status: 'now_showing',
      age_rating: 'T13',
    })
    .returning('*');

  // Next Thursday at 19:00 in Vietnam keeps the weekday price and cancellation window valid.
  const { rows } = await db.raw(`
    SELECT (
      date_trunc('week', statement_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')
      + interval '10 days 19 hours'
    ) AT TIME ZONE 'Asia/Ho_Chi_Minh' AS starts_at
  `);
  const startsAt = rows[0].starts_at;
  [showtime] = await db('showtimes')
    .insert({
      movie_id: movie.id,
      screen_id: screen.id,
      format: '2D',
      starts_at: startsAt,
      ends_at: new Date(startsAt.getTime() + movie.duration_minutes * 60_000),
      status: 'on_sale',
    })
    .returning('*');

  await db('pricing_rules').insert({
    format: '2D',
    day_type: 'weekday',
    base_price: 80000,
    format_surcharge: 0,
    vip_multiplier: 1.25,
    couple_multiplier: 2.1,
  });

  [combo] = await db('combos')
    .insert({
      name: 'Combo Solo',
      slug: 'combo-solo',
      price: 65000,
      is_active: true,
    })
    .returning('*');
});

async function createTwoSeatBooking() {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');

  await db('seat_hold_items').insert(
    seats.map((seat) => ({
      hold_id: hold.id,
      showtime_id: showtime.id,
      seat_id: seat.id,
    })),
  );

  // normal (80000) + vip (80000 * 1.25 = 100000) + combo (65000 * 2 = 130000) = 310000
  const idemKey = randomUUID();
  const res = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', idemKey)
    .send({
      holdId: hold.id,
      combos: [{ comboId: combo.id, quantity: 2 }],
      expectedTotalAmount: 310000,
    });

  assert.equal(res.status, 201);
  return { res, hold, idemKey };
}

test('dashboard keeps paid metrics after check-in and groups by Vietnam showtime day', async () => {
  const { res } = await createTwoSeatBooking();
  const booking = () => db('bookings').where({ id: res.body.data.bookingId });
  const model = createAnalyticsModel(db);
  const range = { from: '2027-01-01T00:00:00+07:00', to: '2027-01-02T00:00:00+07:00' };
  const show = () => db('showtimes').where({ id: showtime.id });
  await show().update({ starts_at: range.from, ends_at: '2027-01-01T02:00:00+07:00' });
  assert.equal((await model.getDashboard(range)).totals.revenue, 0);
  await booking().update({ status: 'confirmed' });
  const paid = await model.getDashboard(range);
  assert.deepEqual(paid.totals, { revenue: 310000, tickets: 2, bookings: 1, capacity: 2, occupancyRate: 100 });
  assert.deepEqual(paid.daily, [{ date: '2027-01-01', ...paid.totals }]);
  await booking().update({ status: 'checked_in' });
  await show().update({ status: 'started' });
  assert.deepEqual(await model.getDashboard(range), paid);
  await show().update({ status: 'scheduled' });
  assert.equal((await model.getDashboard(range)).totals.capacity, 0);
  await show().update({ status: 'completed', starts_at: range.to, ends_at: '2027-01-02T02:00:00+07:00' });
  assert.deepEqual((await model.getDashboard(range)).daily, []);
});

test('POST /bookings creates customer booking from hold, calculates E3 pricing, consumes hold, and allows idempotent replay', async () => {
  const { res, hold, idemKey } = await createTwoSeatBooking();
  assert.equal(res.body.data.seatSubtotal, 180000);
  assert.equal(res.body.data.comboSubtotal, 130000);
  assert.equal(res.body.data.totalAmount, 310000);
  assert.match(res.body.data.bookingCode, /^[A-Z0-9]{10}$/);
  assert.ok(res.body.data.paymentUrl);

  const updatedHold = await db('seat_holds').where({ id: hold.id }).first();
  assert.equal(updatedHold.status, 'consumed');
  assert.equal(updatedHold.booking_id, res.body.data.bookingId);
  assert.equal((await db('seat_hold_items').where({ hold_id: hold.id })).length, 0);

  const bookedSeats = await db('booking_seats').where({ booking_id: res.body.data.bookingId });
  assert.equal(bookedSeats.length, 2);
  assert.equal(bookedSeats.every((s) => s.active === true), true);

  // Replay with same key returns same booking (backed by PostgreSQL idempotency_keys)
  const replay = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', idemKey)
    .send({
      holdId: hold.id,
      combos: [{ comboId: combo.id, quantity: 2 }],
      expectedTotalAmount: 310000,
    });
  assert.equal(replay.status, 201);
  assert.equal(replay.headers.location, `/api/v1/bookings/${res.body.data.bookingId}`);
  assert.equal(replay.headers['cache-control'], 'no-store');
  assert.equal(replay.body.data.bookingId, res.body.data.bookingId);
  assert.equal(replay.body.data.paymentUrl, res.body.data.paymentUrl);

  const idemRow = await db('idempotency_keys')
    .where({ idempotency_key: idemKey.toLowerCase() })
    .first();
  assert.ok(idemRow);
  assert.equal(idemRow.status, 'completed');
  assert.equal(idemRow.response_status, 201);

  // New key on consumed hold -> 404 HOLD_NOT_FOUND
  const reuseConsumed = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({
      holdId: hold.id,
      combos: [],
      expectedTotalAmount: 180000,
    });
  assert.equal(reuseConsumed.status, 404);
  assert.equal(reuseConsumed.body.error.code, 'HOLD_NOT_FOUND');
});

test('POST /bookings/lookup returns guest booking with masked PII and no-store', async () => {
  const guestRawToken = 'guest-lookup-secret-token';
  const guestHash = hashToken(guestRawToken);

  await guestSessionModel.createGuestSession({
    id: randomUUID(),
    tokenHash: guestHash,
    expiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      guest_token_hash: guestHash,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');

  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes = await request(app)
    .post('/api/v1/bookings')
    .set('X-Guest-Token', guestRawToken)
    .set('Idempotency-Key', randomUUID())
    .send({
      holdId: hold.id,
      guest: {
        fullName: 'Khách Demo',
        email: 'guest@example.com',
        phone: '0909876543',
      },
      combos: [],
      expectedTotalAmount: 80000,
    });

  assert.equal(createRes.status, 201);

  const lookupRes = await request(app)
    .post('/api/v1/bookings/lookup')
    .send({
      bookingCode: createRes.body.data.bookingCode,
      contact: 'guest@example.com',
    });

  assert.equal(lookupRes.status, 200);
  assert.equal(lookupRes.headers['cache-control'], 'no-store');
  assert.equal(lookupRes.body.data.customer.fullName, 'Kh*** D***');
  assert.equal(lookupRes.body.data.customer.email, 'gu***@example.com');
  assert.equal(lookupRes.body.data.customer.phone, '090***6543');

  const wrongContactRes = await request(app)
    .post('/api/v1/bookings/lookup')
    .send({
      bookingCode: createRes.body.data.bookingCode,
      contact: 'wrong@example.com',
    });

  assert.equal(wrongContactRes.status, 404);
  assert.equal(wrongContactRes.body.error.code, 'BOOKING_NOT_FOUND');
});

test('expirePendingBookings marks expired pending_payment bookings and releases booking_seats.active', async () => {
  const guestRawToken = 'guest-secret-token';
  const guestHash = hashToken(guestRawToken);
  await guestSessionModel.createGuestSession({
    id: randomUUID(),
    tokenHash: guestHash,
    expiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      guest_token_hash: guestHash,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');

  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const res = await request(app)
    .post('/api/v1/bookings')
    .set('X-Guest-Token', guestRawToken)
    .set('Idempotency-Key', randomUUID())
    .send({
      holdId: hold.id,
      guest: {
        fullName: 'Khách Demo',
        email: 'guest@example.com',
        phone: '0909876543',
      },
      combos: [],
      expectedTotalAmount: 80000,
    });

  assert.equal(res.status, 201);
  const bookingId = res.body.data.bookingId;

  // Move expires_at past buffer cutoff
  await db('bookings')
    .where({ id: bookingId })
    .update({ expires_at: new Date(Date.now() - 120 * 1000) });

  const expiredCount = await bookingModel.expirePendingBookings({ bufferSeconds: 60 });
  assert.equal(expiredCount, 1);

  const expiredBooking = await db('bookings').where({ id: bookingId }).first();
  assert.equal(expiredBooking.status, 'expired');

  const bookingSeats = await db('booking_seats').where({ booking_id: bookingId });
  assert.equal(bookingSeats[0].active, false);

  // Payment session endpoint rejects expired booking with 409 BOOKING_EXPIRED
  const payRes = await request(app)
    .post(`/api/v1/bookings/${bookingId}/payment-sessions`)
    .send({ contact: 'guest@example.com' });
  assert.equal(payRes.status, 409);
  assert.equal(payRes.body.error.code, 'BOOKING_EXPIRED');
});

test('POST /bookings/:id/payment-sessions increments UUID v5 attemptNumber, logged-in Customer can lookup Guest booking with masked PII, and cancel sends string seat labels', async () => {
  const guestRawToken = 'guest-full-flow-token';
  const guestHash = hashToken(guestRawToken);
  await guestSessionModel.createGuestSession({
    id: randomUUID(),
    tokenHash: guestHash,
    expiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });

  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      guest_token_hash: guestHash,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');

  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes = await request(app)
    .post('/api/v1/bookings')
    .set('X-Guest-Token', guestRawToken)
    .set('Idempotency-Key', randomUUID())
    .send({
      holdId: hold.id,
      guest: {
        fullName: 'Khách Demo',
        email: 'guest@example.com',
        phone: '0909876543',
      },
      combos: [],
      expectedTotalAmount: 80000,
    });
  assert.equal(createRes.status, 201);
  const { bookingId, bookingCode } = createRes.body.data;
  assert.equal(paymentCalls[0].idempotencyKey, createPaymentIdempotencyKey(bookingId, 1));
  assert.ok(paymentCalls[0].expiresAt);

  // Mark session #1 failed (even though still before expiry) -> next payment-sessions must create attempt 2
  const bookingBeforeFail = await db('bookings').where({ id: bookingId }).first();
  await db.transaction(async (trx) => {
    await markBookingPaymentSessionFailed(trx, {
      bookingId,
      sessionId: bookingBeforeFail.payment_session_id,
    });
  });

  const retryPayRes = await request(app)
    .post(`/api/v1/bookings/${bookingId}/payment-sessions`)
    .send({ contact: 'guest@example.com' });
  assert.equal(retryPayRes.status, 201);
  assert.equal(paymentCalls[1].idempotencyKey, createPaymentIdempotencyKey(bookingId, 2));
  assert.ok(paymentCalls[1].expiresAt);

  // Logged-in Customer can still lookup a Guest booking with matching contact, PII remains masked
  const customerLookupGuest = await request(app)
    .post('/api/v1/bookings/lookup')
    .set('Authorization', `Bearer ${customerToken}`)
    .send({ bookingCode, contact: 'guest@example.com' });
  assert.equal(customerLookupGuest.status, 200);
  assert.equal(customerLookupGuest.body.data.customer.email, 'gu***@example.com');

  // Confirm then cancel -> releases seats and sends string seat labels ["A1"] asynchronously
  await db('bookings').where({ id: bookingId }).update({ status: 'confirmed' });
  const cancelRes = await request(app)
    .post(`/api/v1/bookings/${bookingId}/cancel`)
    .send({ contact: 'guest@example.com' });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.status, 'cancelled');
  assert.equal((await db('booking_seats').where({ booking_id: bookingId }))[0].active, false);
  await waitForCondition(() => cancelledEmails.length === 1);
  assert.equal(cancelledEmails.length, 1);
  assert.deepEqual(cancelledEmails[0].data.seats, ['A1']);
});

test('retries booking_code collision inside PostgreSQL transaction via SAVEPOINT without 25P02', async () => {
  const [hold1] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold1.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const existingCode = 'DUPCODE001';
  const freshCode = 'FRESHCODE2';
  const firstModel = createBookingModel(db, {
    bookingCodeGenerator: () => existingCode,
  });
  const firstBooking = await firstModel.createBookingFromHold({
    actor: { type: 'customer', userId: customerUser.id },
    input: { holdId: hold1.id, combos: [], expectedTotalAmount: 80000 },
    paymentClient: null,
  });
  assert.equal(firstBooking.bookingCode, existingCode);

  const [hold2] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold2.id,
    showtime_id: showtime.id,
    seat_id: seats[1].id,
  });

  const codes = [existingCode, freshCode];
  let idx = 0;
  const retryModel = createBookingModel(db, {
    bookingCodeGenerator: () => codes[Math.min(idx++, codes.length - 1)],
  });

  const secondBooking = await retryModel.createBookingFromHold({
    actor: { type: 'customer', userId: customerUser.id },
    input: { holdId: hold2.id, combos: [], expectedTotalAmount: 100000 },
    paymentClient: null,
  });
  assert.equal(secondBooking.bookingCode, freshCode);
  assert.equal(idx, 2);

  const stored = await db('bookings').where({ id: secondBooking.bookingId }).first();
  assert.equal(stored.booking_code, freshCode);
});

test('rolls back PostgreSQL idempotency_keys 201 and releases processing lock when booking transaction fails on commit', async () => {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  let shouldFailCommit = true;
  const wrappedDb = new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === 'transaction') {
        return (callback) =>
          target.transaction(async (trx) => {
            const result = await callback(trx);
            if (shouldFailCommit) {
              shouldFailCommit = false;
              throw new Error('Simulated commit failure');
            }
            return result;
          });
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  const commitFailApp = createApp({
    bookingModel: createBookingModel(wrappedDb),
    paymentClient,
    notificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  const idemKey = randomUUID();
  const body = { holdId: hold.id, combos: [], expectedTotalAmount: 80000 };

  const failedRes = await request(commitFailApp)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', idemKey)
    .send(body);
  assert.equal(failedRes.status, 500);

  // Booking chưa hề tồn tại trong DB sau khi rollback.
  const bookingsAfterFail = await db('bookings').where({ hold_id: hold.id });
  assert.equal(bookingsAfterFail.length, 0);

  // Retry cùng Idempotency-Key phải chạy lại và tạo booking thật sự, không replay 201 ảo.
  const retryRes = await request(commitFailApp)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', idemKey)
    .send(body);
  assert.equal(retryRes.status, 201);

  const stored = await db('bookings').where({ id: retryRes.body.data.bookingId }).first();
  assert.ok(stored);
  assert.equal(stored.hold_id, hold.id);
});

test('POST /bookings/:id/cancel returns 200 immediately while slow or failing notification runs in background', async () => {
  const { privateKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });

  // Case 1: Notification Service chậm + trả 503 ở lần đầu rồi 202 ở lần retry.
  const [hold1] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold1.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes1 = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold1.id, combos: [], expectedTotalAmount: 80000 });
  assert.equal(createRes1.status, 201);
  const bookingId1 = createRes1.body.data.bookingId;
  await db('bookings').where({ id: bookingId1 }).update({ status: 'confirmed' });

  let fetchCalls = 0;
  let releaseFirstSlowFetch;
  let firstAttemptFinished = false;
  const sentHeaders = [];
  const slowNotificationClient = createNotificationClient({
    baseUrl: 'http://notification:4002',
    getPrivateKeyPem: () => privateKey,
    retryDelaysMs: [0, 0, 0],
    fetchImpl: (_url, init) => {
      fetchCalls += 1;
      sentHeaders.push(init.headers);
      if (fetchCalls === 1) {
        return new Promise((resolve) => {
          releaseFirstSlowFetch = () => {
            firstAttemptFinished = true;
            resolve({ ok: false, status: 503 });
          };
        });
      }
      return Promise.resolve({
        ok: true,
        status: 202,
        json: async () => ({ accepted: true, emailLogId: 'pg-queued-mail-1' }),
      });
    },
  });

  const slowNotifyApp = createApp({
    bookingModel,
    paymentClient,
    notificationClient: slowNotificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  const cancelRes1 = await request(slowNotifyApp)
    .post(`/api/v1/bookings/${bookingId1}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});

  // Request hủy phải trả 200 ngay cả khi Notification Service chưa trả lời.
  assert.equal(cancelRes1.status, 200);
  assert.equal(cancelRes1.body.data.status, 'cancelled');
  assert.equal(firstAttemptFinished, false);
  assert.equal((await db('booking_seats').where({ booking_id: bookingId1 }))[0].active, false);

  await waitForCondition(() => typeof releaseFirstSlowFetch === 'function');
  releaseFirstSlowFetch();
  await slowNotificationClient.flushPendingNotifications();

  assert.equal(fetchCalls, 2);
  assert.equal(slowNotificationClient.getPendingCount(), 0);
  const expectedKey = createNotificationIdempotencyKey(bookingId1, 'booking-cancelled');
  assert.equal(sentHeaders[0]['Idempotency-Key'], expectedKey);
  assert.equal(sentHeaders[1]['Idempotency-Key'], expectedKey);

  // Case 2: Notification Service lỗi mạng toàn bộ các lần retry -> hủy vé vẫn trả 200 và nhả ghế.
  const [hold2] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold2.id,
    showtime_id: showtime.id,
    seat_id: seats[1].id,
  });

  const createRes2 = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold2.id, combos: [], expectedTotalAmount: 100000 });
  assert.equal(createRes2.status, 201);
  const bookingId2 = createRes2.body.data.bookingId;
  await db('bookings').where({ id: bookingId2 }).update({ status: 'confirmed' });

  let failedAttempts = 0;
  const failingNotificationClient = createNotificationClient({
    baseUrl: 'http://notification:4002',
    getPrivateKeyPem: () => privateKey,
    retryDelaysMs: [0, 0, 0],
    fetchImpl: async () => {
      failedAttempts += 1;
      throw new Error('ECONNREFUSED');
    },
  });

  const failingNotifyApp = createApp({
    bookingModel,
    paymentClient,
    notificationClient: failingNotificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  const cancelRes2 = await request(failingNotifyApp)
    .post(`/api/v1/bookings/${bookingId2}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});

  assert.equal(cancelRes2.status, 200);
  assert.equal(cancelRes2.body.data.status, 'cancelled');
  assert.equal((await db('booking_seats').where({ booking_id: bookingId2 }))[0].active, false);

  await failingNotificationClient.flushPendingNotifications();
  assert.equal(failedAttempts, 4);
  assert.equal(failingNotificationClient.getPendingCount(), 0);
});

test('POST /bookings/:id/payment-sessions serializes concurrent retry requests for the same booking in PostgreSQL', async () => {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold.id, combos: [], expectedTotalAmount: 80000 });
  assert.equal(createRes.status, 201);
  const bookingId = createRes.body.data.bookingId;

  const storedBefore = await db('bookings').where({ id: bookingId }).first();
  await db.transaction(async (trx) => {
    await markBookingPaymentSessionFailed(trx, {
      bookingId,
      sessionId: storedBefore.payment_session_id,
    });
  });

  let slowPaymentCalls = 0;
  let releaseSlowSession;
  const serializedPaymentClient = {
    async createSession({ bookingId: id, amount }) {
      slowPaymentCalls += 1;
      const callNum = slowPaymentCalls;
      return new Promise((resolve) => {
        releaseSlowSession = () =>
          resolve({
            sessionId: randomUUID(),
            paymentUrl: `https://payment.example.com/pay/pg-serialized-${callNum}-${id}-${amount}`,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          });
      });
    },
  };

  const serializedApp = createApp({
    bookingModel,
    paymentClient: serializedPaymentClient,
    notificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  const bothResponses = Promise.all([
    request(serializedApp)
      .post(`/api/v1/bookings/${bookingId}/payment-sessions`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({}),
    request(serializedApp)
      .post(`/api/v1/bookings/${bookingId}/payment-sessions`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({}),
  ]);

  await waitForCondition(() => typeof releaseSlowSession === 'function', 3000);
  assert.equal(slowPaymentCalls, 1);
  releaseSlowSession();

  const [res1, res2] = await bothResponses;
  assert.equal(slowPaymentCalls, 1);
  assert.deepEqual([res1.status, res2.status].sort(), [200, 201]);
  assert.equal(res1.body.data.paymentUrl, res2.body.data.paymentUrl);

  const storedAfter = await db('bookings').where({ id: bookingId }).first();
  assert.equal(storedAfter.payment_attempt_count, 2);
  assert.equal(storedAfter.payment_url, res1.body.data.paymentUrl);
});

test('POST /bookings/:id/payment-sessions returns 409 BOOKING_NOT_PAYABLE when booking is cancelled while createSession is in-flight', async () => {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold.id, combos: [], expectedTotalAmount: 80000 });
  assert.equal(createRes.status, 201);
  const bookingId = createRes.body.data.bookingId;

  const storedBefore = await db('bookings').where({ id: bookingId }).first();
  await db.transaction(async (trx) => {
    await markBookingPaymentSessionFailed(trx, {
      bookingId,
      sessionId: storedBefore.payment_session_id,
    });
  });

  let releaseSlowSession;
  const racePaymentClient = {
    async createSession({ bookingId: id }) {
      return new Promise((resolve) => {
        releaseSlowSession = () =>
          resolve({
            sessionId: randomUUID(),
            paymentUrl: `https://payment.example.com/pay/pg-orphan-retry-${id}`,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          });
      });
    },
  };

  const raceApp = createApp({
    bookingModel,
    paymentClient: racePaymentClient,
    notificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  // Khởi chạy request Supertest ngay để createSession thực sự chạy trước khi waitForCondition.
  const payPromise = request(raceApp)
    .post(`/api/v1/bookings/${bookingId}/payment-sessions`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({})
    .then((res) => res);

  await waitForCondition(() => typeof releaseSlowSession === 'function', 3000);

  // Hủy đơn trong lúc Payment Service đang xử lý tạo phiên.
  const cancelRes = await request(raceApp)
    .post(`/api/v1/bookings/${bookingId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.status, 'cancelled');

  releaseSlowSession();

  const payRes = await payPromise;
  assert.equal(payRes.status, 409);
  assert.equal(payRes.body.error.code, 'BOOKING_NOT_PAYABLE');
  assert.equal(payRes.body.data, undefined);

  const storedAfter = await db('bookings').where({ id: bookingId }).first();
  assert.equal(storedAfter.status, 'cancelled');
  assert.equal(storedAfter.payment_session_id, null);
  assert.equal(storedAfter.payment_url, null);
  assert.equal((await db('booking_seats').where({ booking_id: bookingId }))[0].active, false);
});

test('POST /bookings does not return orphaned paymentUrl when booking is cancelled while initial createSession is in-flight', async () => {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[1].id,
  });

  let createdBookingId = null;
  let releaseInitialSession;
  const raceCreatePaymentClient = {
    async createSession({ bookingId: id }) {
      createdBookingId = id;
      return new Promise((resolve) => {
        releaseInitialSession = () =>
          resolve({
            sessionId: randomUUID(),
            paymentUrl: `https://payment.example.com/pay/pg-orphan-create-${id}`,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          });
      });
    },
  };

  const raceCreateApp = createApp({
    bookingModel,
    paymentClient: raceCreatePaymentClient,
    notificationClient,
    guestSessionModel,
    idempotencyModel,
  });

  const createPromise = request(raceCreateApp)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold.id, combos: [], expectedTotalAmount: 100000 })
    .then((res) => res);

  await waitForCondition(
    () => Boolean(createdBookingId) && typeof releaseInitialSession === 'function',
    3000,
  );

  // Đơn đã commit trong DB trước khi gọi Payment Service -> hủy thành công trong lúc createSession đang chờ.
  const cancelRes = await request(raceCreateApp)
    .post(`/api/v1/bookings/${createdBookingId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.status, 'cancelled');

  releaseInitialSession();

  const createRes = await createPromise;
  assert.equal(createRes.status, 201);
  assert.equal(createRes.body.data.bookingId, createdBookingId);
  assert.equal(createRes.body.data.status, 'cancelled');
  assert.equal(createRes.body.data.paymentUrl, null);
  assert.equal(createRes.body.data.paymentExpiresAt, null);

  const storedAfter = await db('bookings').where({ id: createdBookingId }).first();
  assert.equal(storedAfter.status, 'cancelled');
  assert.equal(storedAfter.payment_session_id, null);
  assert.equal(storedAfter.payment_url, null);
  assert.equal((await db('booking_seats').where({ booking_id: createdBookingId }))[0].active, false);
});

test('POST /bookings/:id/cancel blocks pending_payment bookings with active payment session and allows cancel after session fails', async () => {
  const [hold] = await db('seat_holds')
    .insert({
      showtime_id: showtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold.id,
    showtime_id: showtime.id,
    seat_id: seats[0].id,
  });

  const createRes = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold.id, combos: [], expectedTotalAmount: 80000 });
  assert.equal(createRes.status, 201);
  const { bookingId, bookingCode } = createRes.body.data;
  assert.ok(createRes.body.data.paymentUrl);

  // Lookup, detail và list đều phải trả canCancel = false khi đang có phiên thanh toán hoạt động.
  const [detailRes, listRes, lookupRes] = await Promise.all([
    request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${customerToken}`),
    request(app)
      .get('/api/v1/bookings/me')
      .set('Authorization', `Bearer ${customerToken}`),
    request(app)
      .post('/api/v1/bookings/lookup')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingCode }),
  ]);
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.body.data.canCancel, false);
  assert.ok(detailRes.body.data.cancelPolicyReason);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data[0].canCancel, false);
  assert.equal(lookupRes.status, 200);
  assert.equal(lookupRes.body.data.canCancel, false);

  // Gọi hủy trực tiếp phải bị từ chối với 409 BOOKING_NOT_CANCELLABLE và giữ nguyên ghế.
  const blockedCancel = await request(app)
    .post(`/api/v1/bookings/${bookingId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});
  assert.equal(blockedCancel.status, 409);
  assert.equal(blockedCancel.body.error.code, 'BOOKING_NOT_CANCELLABLE');
  assert.equal((await db('bookings').where({ id: bookingId }).first()).status, 'pending_payment');
  assert.equal((await db('booking_seats').where({ booking_id: bookingId }))[0].active, true);

  // Sau khi phiên thanh toán thất bại (webhook payment.failed) -> cho phép hủy đơn an toàn.
  const stored = await db('bookings').where({ id: bookingId }).first();
  await db.transaction(async (trx) => {
    await markBookingPaymentSessionFailed(trx, {
      bookingId,
      sessionId: stored.payment_session_id,
    });
  });

  const detailAfterFail = await request(app)
    .get(`/api/v1/bookings/${bookingId}`)
    .set('Authorization', `Bearer ${customerToken}`);
  assert.equal(detailAfterFail.status, 200);
  assert.equal(detailAfterFail.body.data.canCancel, true);
  assert.equal(detailAfterFail.body.data.paymentUrl, null);

  const allowedCancel = await request(app)
    .post(`/api/v1/bookings/${bookingId}/cancel`)
    .set('Authorization', `Bearer ${customerToken}`)
    .send({});
  assert.equal(allowedCancel.status, 200);
  assert.equal(allowedCancel.body.data.status, 'cancelled');
  assert.equal((await db('booking_seats').where({ booking_id: bookingId }))[0].active, false);
});

test('GET /admin/bookings, GET /admin/bookings/:id, and POST /admin/bookings/:id/cancel enforce RBAC, cinema scope, +07:00 dates, escaped q search, and atomic cancel', async () => {
  const [adminUser] = await db('users')
    .insert({
      full_name: 'Admin User',
      email: 'admin@example.com',
      phone: '0909000001',
      password_hash: 'hash',
      role: 'admin',
      is_active: true,
    })
    .returning('*');
  const [managerUser] = await db('users')
    .insert({
      full_name: 'Manager Q1',
      email: 'manager@example.com',
      phone: '0909000002',
      password_hash: 'hash',
      role: 'manager',
      is_active: true,
    })
    .returning('*');

  const cinema1 = await db('cinemas').where({ slug: 'cinevn-q1' }).first();
  const movie = await db('movies').where({ slug: 'phim-test-booking' }).first();
  const [cinema2] = await db('cinemas')
    .insert({
      name: 'CineVN Q7',
      slug: 'cinevn-q7',
      address: '456 Nguyễn Văn Linh',
      city: 'HCM',
      is_active: true,
    })
    .returning('*');
  const [screen2] = await db('screens')
    .insert({
      cinema_id: cinema2.id,
      name: 'Screen 2',
      is_active: true,
    })
    .returning('*');
  const [seat2] = await db('seats')
    .insert({
      screen_id: screen2.id,
      row_label: 'B',
      col_number: 1,
      seat_type: 'normal',
      is_active: true,
    })
    .returning('*');

  // Ensure weekend pricing rule exists too so soonShowtime (now + 60m) works on any day of week
  await db('pricing_rules').insert({
    format: '2D',
    day_type: 'weekend',
    base_price: 80000,
    format_surcharge: 0,
    vip_multiplier: 1.25,
    couple_multiplier: 2.1,
  });

  // Showtime at Cinema 1 starting in 60 minutes (< 2h customer cutoff, still valid for Admin cancel)
  const screen1 = await db('screens').where({ cinema_id: cinema1.id }).first();
  const soonStart = new Date(Date.now() + 60 * 60 * 1000);
  const [soonShowtime] = await db('showtimes')
    .insert({
      movie_id: movie.id,
      screen_id: screen1.id,
      format: '2D',
      starts_at: soonStart,
      ends_at: new Date(soonStart.getTime() + 120 * 60 * 1000),
      status: 'on_sale',
    })
    .returning('*');

  const [showtime2] = await db('showtimes')
    .insert({
      movie_id: movie.id,
      screen_id: screen2.id,
      format: '2D',
      starts_at: showtime.starts_at,
      ends_at: showtime.ends_at,
      status: 'on_sale',
    })
    .returning('*');

  const adminToken = await signAccessToken({
    userId: adminUser.id,
    role: 'admin',
    cinemaIds: [],
  });
  const managerToken = await signAccessToken({
    userId: managerUser.id,
    role: 'manager',
    cinemaIds: [cinema1.id],
  });

  // 1) Confirmed Customer booking at Cinema 1 (created inside a known VN date)
  const [hold1] = await db('seat_holds')
    .insert({
      showtime_id: soonShowtime.id,
      user_id: customerUser.id,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold1.id,
    showtime_id: soonShowtime.id,
    seat_id: seats[0].id,
  });
  const booking1Res = await request(app)
    .post('/api/v1/bookings')
    .set('Authorization', `Bearer ${customerToken}`)
    .set('Idempotency-Key', randomUUID())
    .send({ holdId: hold1.id, combos: [], expectedTotalAmount: 80000 });
  assert.equal(booking1Res.status, 201);
  const booking1Id = booking1Res.body.data.bookingId;
  await db('bookings')
    .where({ id: booking1Id })
    .update({
      status: 'confirmed',
      payment_session_status: 'succeeded',
      payment_url: null,
      created_at: new Date('2026-12-26T17:30:00.000Z'), // 2026-12-27 00:30 +07:00
    });

  // 2) Pending-payment Guest booking at Cinema 2 (active payment session)
  const guestRawToken = 'guest-admin-bookings-test-token';
  const guestHash = hashToken(guestRawToken);
  await guestSessionModel.createGuestSession({
    id: randomUUID(),
    tokenHash: guestHash,
    expiresAt: new Date(Date.now() + 20 * 60 * 1000),
  });
  const [hold2] = await db('seat_holds')
    .insert({
      showtime_id: showtime2.id,
      guest_token_hash: guestHash,
      status: 'active',
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    })
    .returning('*');
  await db('seat_hold_items').insert({
    hold_id: hold2.id,
    showtime_id: showtime2.id,
    seat_id: seat2.id,
  });
  const booking2Res = await request(app)
    .post('/api/v1/bookings')
    .set('X-Guest-Token', guestRawToken)
    .set('Idempotency-Key', randomUUID())
    .send({
      holdId: hold2.id,
      combos: [],
      expectedTotalAmount: 80000,
      guest: {
        fullName: 'Khách Lẻ Q7',
        email: 'guest.q7@example.com',
        phone: '0988777666',
      },
    });
  assert.equal(booking2Res.status, 201);
  const booking2Id = booking2Res.body.data.bookingId;
  await db('bookings')
    .where({ id: booking2Id })
    .update({
      created_at: new Date('2026-12-26T16:30:00.000Z'), // 2026-12-26 23:30 +07:00
    });

  // Admin sees both bookings, with no paymentUrl or qrPayload leaked
  const adminList = await request(app)
    .get('/api/v1/admin/bookings?page=1&pageSize=10')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(adminList.status, 200);
  assert.equal(adminList.headers['cache-control'], 'no-store');
  assert.equal(adminList.body.pagination.total, 2);
  for (const item of adminList.body.data) {
    assert.equal('paymentUrl' in item, false);
    assert.equal('qrPayload' in item, false);
  }

  // +07:00 date range: 2026-12-27 matches only booking1 (17:30Z = 00:30+07 on Dec 27)
  const vnDateList = await request(app)
    .get('/api/v1/admin/bookings?from=2026-12-27&to=2026-12-27')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(vnDateList.status, 200);
  assert.equal(vnDateList.body.pagination.total, 1);
  assert.equal(vnDateList.body.data[0].bookingId, booking1Id);

  // q search matches guest phone/email and escapes SQL wildcard '%'
  const guestSearch = await request(app)
    .get('/api/v1/admin/bookings?q=0988777666')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(guestSearch.status, 200);
  assert.equal(guestSearch.body.pagination.total, 1);
  assert.equal(guestSearch.body.data[0].bookingId, booking2Id);

  const wildcardSearch = await request(app)
    .get('/api/v1/admin/bookings?q=%25')
    .set('Authorization', `Bearer ${adminToken}`);
  assert.equal(wildcardSearch.status, 200);
  assert.equal(wildcardSearch.body.pagination.total, 0);

  // Manager scoped to Cinema 1 sees only booking1 in list, gets 200 on booking1 detail, 404 on booking2 detail, 403 on cancel
  const managerList = await request(app)
    .get('/api/v1/admin/bookings')
    .set('Authorization', `Bearer ${managerToken}`);
  assert.equal(managerList.status, 200);
  assert.equal(managerList.body.pagination.total, 1);
  assert.equal(managerList.body.data[0].bookingId, booking1Id);

  const managerDetailOk = await request(app)
    .get(`/api/v1/admin/bookings/${booking1Id}`)
    .set('Authorization', `Bearer ${managerToken}`);
  assert.equal(managerDetailOk.status, 200);
  assert.equal(managerDetailOk.body.data.bookingId, booking1Id);
  assert.equal('paymentUrl' in managerDetailOk.body.data, false);
  assert.equal('qrPayload' in managerDetailOk.body.data, false);

  const managerDetailCrossCinema = await request(app)
    .get(`/api/v1/admin/bookings/${booking2Id}`)
    .set('Authorization', `Bearer ${managerToken}`);
  assert.equal(managerDetailCrossCinema.status, 404);

  const managerCancelForbidden = await request(app)
    .post(`/api/v1/admin/bookings/${booking1Id}/cancel`)
    .set('Authorization', `Bearer ${managerToken}`)
    .send({ reason: 'Manager cannot cancel' });
  assert.equal(managerCancelForbidden.status, 403);

  // Admin cannot cancel pending_payment with active session (409 PAYMENT_SESSION_ACTIVE)
  const activeSessionCancel = await request(app)
    .post(`/api/v1/admin/bookings/${booking2Id}/cancel`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Khách yêu cầu hủy khi đang thanh toán' });
  assert.equal(activeSessionCancel.status, 409);
  assert.equal(activeSessionCancel.body.error.code, 'PAYMENT_SESSION_ACTIVE');
  assert.equal((await db('booking_seats').where({ booking_id: booking2Id }))[0].active, true);

  // After payment session fails, Admin can cancel pending_payment without sending cancellation email
  const booking2Row = await db('bookings').where({ id: booking2Id }).first();
  await db.transaction(async (trx) => {
    await markBookingPaymentSessionFailed(trx, {
      bookingId: booking2Id,
      sessionId: booking2Row.payment_session_id,
    });
  });
  const pendingCancelOk = await request(app)
    .post(`/api/v1/admin/bookings/${booking2Id}/cancel`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Phiên thanh toán lỗi, giải phóng ghế' });
  assert.equal(pendingCancelOk.status, 200);
  assert.equal(pendingCancelOk.body.data.status, 'cancelled');
  assert.equal((await db('booking_seats').where({ booking_id: booking2Id }))[0].active, false);
  assert.equal(cancelledEmails.length, 0);

  // Admin cancels confirmed booking even though showtime is < 2h away (still startsAt > now)
  const confirmedCancelOk = await request(app)
    .post(`/api/v1/admin/bookings/${booking1Id}/cancel`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Sự cố phòng chiếu, hủy vé khẩn cấp' });
  assert.equal(confirmedCancelOk.status, 200);
  assert.equal(confirmedCancelOk.body.data.status, 'cancelled');
  assert.equal(
    confirmedCancelOk.body.data.adminCancelReason,
    'Sự cố phòng chiếu, hủy vé khẩn cấp',
  );
  assert.equal(confirmedCancelOk.body.data.canAdminCancel, false);
  assert.equal((await db('booking_seats').where({ booking_id: booking1Id }))[0].active, false);
  await waitForCondition(() => cancelledEmails.length === 1, 1000);
  assert.equal(cancelledEmails[0].bookingId, booking1Id);

  // Re-cancelling already-cancelled booking fails with 409 BOOKING_NOT_CANCELLABLE
  const repeatCancel = await request(app)
    .post(`/api/v1/admin/bookings/${booking1Id}/cancel`)
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ reason: 'Hủy lại lần 2' });
  assert.equal(repeatCancel.status, 409);
  assert.equal(repeatCancel.body.error.code, 'BOOKING_NOT_CANCELLABLE');
});

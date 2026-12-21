// Run explicitly with:
// WEBHOOK_AUTH_TEST_DATABASE_URL=..._test npm run test:webhook-auth:db --workspace=@cinema/api
import '../src/openapi/extendZod.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import createKnex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, test, vi } from 'vitest';
import { BOOKING_STATUSES, ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { createKnexAdminUsersModel } from '../src/models/adminUsers.model.js';
import { createKnexAuthModel } from '../src/models/auth.model.js';
import { createKnexWebhookModel } from '../src/models/webhook.model.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';
import { signPaymentWebhookPayload } from '../src/utils/webhookHmac.js';

const connection = process.env.WEBHOOK_AUTH_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error(
    'Set WEBHOOK_AUTH_TEST_DATABASE_URL to a dedicated database ending in _test',
  );
}

const schema = `webhook_auth_test_${randomUUID().replaceAll('-', '')}`;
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

const authModel = createKnexAuthModel(db);
const adminUsersModel = createKnexAdminUsersModel(db);
const webhookModel = createKnexWebhookModel(db);

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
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
  await db('processed_webhook_events').delete();
  await db('booking_seats').delete();
  await db('bookings').delete();
  await db('seat_hold_items').delete();
  await db('seat_holds').delete();
  await db('showtimes').delete();
  await db('seats').delete();
  await db('screens').delete();
  await db('movies').delete();
  await db('cinema_staff_assignments').delete();
  await db('cinemas').delete();
  await db('password_reset_tokens').delete();
  await db('refresh_tokens').delete();
  await db('users').delete();
});

test('createKnexWebhookModel commits payment.succeeded, deduplicates eventId, and releases seats on payment.expired in PostgreSQL', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'CineVN PG', slug: 'cinevn-pg', address: '123 Lê Lợi', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Phòng 1' })
    .returning('*');
  const [seat1, seat2] = await db('seats')
    .insert([
      { screen_id: screen.id, row_label: 'A', col_number: 1, seat_type: 'normal' },
      { screen_id: screen.id, row_label: 'A', col_number: 2, seat_type: 'normal' },
    ])
    .returning('*');
  const [movie] = await db('movies')
    .insert({
      title: 'Phim PG',
      slug: 'phim-pg',
      duration_minutes: 100,
      status: 'now_showing',
      age_rating: 'P',
    })
    .returning('*');
  const [showtime] = await db('showtimes')
    .insert({
      movie_id: movie.id,
      screen_id: screen.id,
      format: '2D',
      status: 'on_sale',
      starts_at: db.raw("now() + interval '1 day'"),
      ends_at: db.raw("now() + interval '1 day 2 hours'"),
    })
    .returning('*');

  const [holdConfirm, holdExpire] = await db('seat_holds')
    .insert([
      {
        showtime_id: showtime.id,
        guest_token_hash: hashToken(randomUUID()),
        status: 'consumed',
        expires_at: db.raw("now() + interval '10 minutes'"),
      },
      {
        showtime_id: showtime.id,
        guest_token_hash: hashToken(randomUUID()),
        status: 'consumed',
        expires_at: db.raw("now() + interval '10 minutes'"),
      },
    ])
    .returning('*');

  const hasPaymentCols = await db.schema.hasColumn('bookings', 'payment_session_status');
  const confirmSessionId = randomUUID();
  const expireSessionId = randomUUID();

  const [bookingConfirm] = await db('bookings')
    .insert({
      booking_code: 'PGCONF0001',
      hold_id: holdConfirm.id,
      showtime_id: showtime.id,
      guest_name: 'Nguyễn An',
      guest_email: 'an.pg@example.com',
      guest_phone: '0901234567',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      total_amount: 150000,
      ...(hasPaymentCols
        ? {
            payment_session_id: confirmSessionId,
            payment_session_status: 'pending',
            payment_url: 'https://payment.example/pg-confirm',
            payment_expires_at: new Date(Date.now() + 10 * 60 * 1000),
          }
        : {}),
    })
    .returning('*');
  await db('booking_seats').insert({
    booking_id: bookingConfirm.id,
    showtime_id: showtime.id,
    seat_id: seat1.id,
    seat_price: 150000,
    active: true,
  });

  const [bookingExpire] = await db('bookings')
    .insert({
      booking_code: 'PGEXPI0002',
      hold_id: holdExpire.id,
      showtime_id: showtime.id,
      guest_name: 'Trần Bình',
      guest_email: 'binh.pg@example.com',
      guest_phone: '0907654321',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      total_amount: 95000,
      ...(hasPaymentCols
        ? {
            payment_session_id: expireSessionId,
            payment_session_status: 'pending',
            payment_url: 'https://payment.example/pg-expire',
            payment_expires_at: new Date(Date.now() + 10 * 60 * 1000),
          }
        : {}),
    })
    .returning('*');
  await db('booking_seats').insert({
    booking_id: bookingExpire.id,
    showtime_id: showtime.id,
    seat_id: seat2.id,
    seat_price: 95000,
    active: true,
  });

  const sentTickets = [];
  const notificationClient = {
    sendTicketIssued: vi.fn(async (payload) => {
      sentTickets.push(payload);
      return { sent: true, accepted: true, emailLogId: 'log-pg-1' };
    }),
  };

  const app = createApp({
    webhookModel,
    notificationClient,
    getWebhookSecret: () => env.PAYMENT_WEBHOOK_SECRET,
  });

  const sendSigned = (payloadObj) => {
    const rawBody = JSON.stringify(payloadObj);
    const timestamp = String(Date.now());
    const signature = signPaymentWebhookPayload({
      eventId: payloadObj.eventId,
      timestamp,
      rawBody,
      secret: env.PAYMENT_WEBHOOK_SECRET,
    });
    return request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('X-Event-Id', payloadObj.eventId)
      .set('X-Timestamp', timestamp)
      .set('X-Signature', signature)
      .send(rawBody);
  };

  const okRes = await sendSigned({
    eventId: 'evt_pg_ok_1',
    type: 'payment.succeeded',
    sessionId: confirmSessionId,
    bookingRef: bookingConfirm.id,
    amount: 150000,
    currency: 'VND',
    occurredAt: new Date().toISOString(),
  });
  assert.equal(okRes.status, 200);
  assert.deepEqual(okRes.body, { received: true, duplicate: false });

  const confirmedRow = await db('bookings').where({ id: bookingConfirm.id }).first();
  assert.equal(confirmedRow.status, BOOKING_STATUSES.CONFIRMED);
  if (hasPaymentCols) {
    assert.equal(confirmedRow.payment_session_status, 'succeeded');
  }
  const processedRow = await db('processed_webhook_events')
    .where({ event_id: 'evt_pg_ok_1' })
    .first();
  assert.ok(processedRow);

  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(sentTickets.length, 1);
  assert.equal(sentTickets[0].to, 'an.pg@example.com');
  assert.deepEqual(sentTickets[0].data.seats, ['A1']);
  assert.equal(sentTickets[0].data.qrPayload, 'PGCONF0001');

  const dupRes = await sendSigned({
    eventId: 'evt_pg_ok_1',
    type: 'payment.succeeded',
    sessionId: confirmSessionId,
    bookingRef: bookingConfirm.id,
    amount: 150000,
    currency: 'VND',
    occurredAt: new Date().toISOString(),
  });
  assert.equal(dupRes.status, 200);
  assert.deepEqual(dupRes.body, { received: true, duplicate: true });
  assert.equal(sentTickets.length, 1);

  // payment.expired only marks the payment session expired; booking stays pending_payment and seats stay active until grace-period expiry
  const expRes = await sendSigned({
    eventId: 'evt_pg_exp_1',
    type: 'payment.expired',
    sessionId: expireSessionId,
    bookingRef: bookingExpire.id,
    amount: 95000,
    currency: 'VND',
    occurredAt: new Date().toISOString(),
  });
  assert.equal(expRes.status, 200);
  assert.deepEqual(expRes.body, { received: true, duplicate: false });
  const expEventRow = await db('processed_webhook_events')
    .where({ event_id: 'evt_pg_exp_1' })
    .first();
  assert.ok(expEventRow);
  const stillPendingRow = await db('bookings').where({ id: bookingExpire.id }).first();
  assert.equal(stillPendingRow.status, BOOKING_STATUSES.PENDING_PAYMENT);
  if (hasPaymentCols) {
    assert.equal(stillPendingRow.payment_session_status, 'expired');
    assert.equal(stillPendingRow.payment_url, null);
    assert.equal(stillPendingRow.payment_expires_at, null);
  }
  const stillActiveSeat = await db('booking_seats').where({ booking_id: bookingExpire.id }).first();
  assert.equal(stillActiveSeat.active, true);

  // Separate booking-expiry transition expires the booking and releases seats
  await webhookModel.withTransaction((trx) =>
    webhookModel.transitionBooking(trx, {
      bookingId: bookingExpire.id,
      to: BOOKING_STATUSES.EXPIRED,
      actor: 'expiry_job',
    }),
  );
  const expiredRow = await db('bookings').where({ id: bookingExpire.id }).first();
  assert.equal(expiredRow.status, BOOKING_STATUSES.EXPIRED);
  const expiredSeat = await db('booking_seats').where({ booking_id: bookingExpire.id }).first();
  assert.equal(expiredSeat.active, false);
});

test('createKnexAuthModel.completePasswordReset and createKnexAdminUsersModel enforce transactions and token revocation in PostgreSQL', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'CineVN Admin PG', slug: 'cinevn-admin-pg', address: '123 Hai Bà Trưng', city: 'HCM' })
    .returning('*');

  const createdStaff = await adminUsersModel.createUser({
    fullName: 'Nhân viên PG',
    email: 'staff.pg@cinema.vn',
    phone: '0901112223',
    passwordHash: 'hash_v1',
    role: ROLES.STAFF,
    cinemaIds: [cinema.id],
  });
  assert.deepEqual(createdStaff.cinemaIds, [cinema.id]);

  const tokenId = randomUUID();
  const resetHash = hashToken('reset-secret-token-pg-12345');
  await authModel.createPasswordResetToken({
    id: tokenId,
    userId: createdStaff.id,
    tokenHash: resetHash,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  await db('refresh_tokens').insert({
    id: randomUUID(),
    user_id: createdStaff.id,
    token_hash: hashToken('refresh-1'),
    family_id: randomUUID(),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  const resetOk = await authModel.completePasswordReset({
    tokenId,
    userId: createdStaff.id,
    passwordHash: 'hash_v2',
  });
  assert.equal(resetOk, true);

  const userAfterReset = await db('users').where({ id: createdStaff.id }).first();
  assert.equal(userAfterReset.password_hash, 'hash_v2');
  const resetTokenRow = await authModel.findPasswordResetTokenByHash(resetHash);
  assert.ok(resetTokenRow.used_at);
  const activeRefreshAfterReset = await db('refresh_tokens')
    .where({ user_id: createdStaff.id })
    .whereNull('revoked_at');
  assert.equal(activeRefreshAfterReset.length, 0);

  await db('refresh_tokens').insert({
    id: randomUUID(),
    user_id: createdStaff.id,
    token_hash: hashToken('refresh-2'),
    family_id: randomUUID(),
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });

  const updatedToCustomer = await adminUsersModel.updateUser(createdStaff.id, {
    role: ROLES.CUSTOMER,
  });
  assert.equal(updatedToCustomer.role, ROLES.CUSTOMER);
  assert.deepEqual(updatedToCustomer.cinemaIds, []);

  const activeRefreshAfterRoleChange = await db('refresh_tokens')
    .where({ user_id: createdStaff.id })
    .whereNull('revoked_at');
  assert.equal(activeRefreshAfterRoleChange.length, 0);

  const listResult = await adminUsersModel.listUsers({
    page: 1,
    pageSize: 10,
    q: 'Nhân viên',
    role: ROLES.CUSTOMER,
  });
  assert.equal(listResult.total, 1);
  assert.equal(listResult.data[0].id, createdStaff.id);

  // Concurrent role downgrade and cinema assignment under FOR UPDATE leaves zero assignments for CUSTOMER
  const concurrentStaff = await adminUsersModel.createUser({
    fullName: 'Nhân viên Race',
    email: 'race.pg@cinema.vn',
    phone: '0901112299',
    passwordHash: 'hash_v1',
    role: ROLES.STAFF,
    cinemaIds: [cinema.id],
  });
  const [downgradeRes, assignRes] = await Promise.all([
    adminUsersModel.updateUser(concurrentStaff.id, { role: ROLES.CUSTOMER }),
    adminUsersModel.assignCinemas(concurrentStaff.id, [cinema.id]),
  ]);
  assert.equal(downgradeRes.role, ROLES.CUSTOMER);
  assert.ok(['ok', 'invalid_role'].includes(assignRes.status));
  const assignmentsAfterRace = await db('cinema_staff_assignments').where({
    user_id: concurrentStaff.id,
  });
  assert.equal(assignmentsAfterRace.length, 0);

  // Stale admin/staff JWT is immediately rejected/demoted against live PostgreSQL user state
  const authCheckApp = createApp({ authModel, adminUsersModel });
  const staleAdminToken = await signAccessToken({
    userId: concurrentStaff.id,
    role: ROLES.ADMIN,
  });
  const staleAfterRoleChangeCheck = await request(authCheckApp)
    .get('/api/v1/admin/users')
    .set('Authorization', `Bearer ${staleAdminToken}`);
  assert.equal(staleAfterRoleChangeCheck.status, 401);

  const concurrentAfterDowngrade = await authModel.findUserById(concurrentStaff.id);
  const currentVersionOutdatedRoleToken = await signAccessToken({
    userId: concurrentStaff.id,
    role: ROLES.ADMIN,
    tokenVersion: Number(concurrentAfterDowngrade.token_version ?? 0),
  });
  const demotedCheck = await request(authCheckApp)
    .get('/api/v1/admin/users')
    .set('Authorization', `Bearer ${currentVersionOutdatedRoleToken}`);
  assert.equal(demotedCheck.status, 403);

  await adminUsersModel.updateUser(concurrentStaff.id, { isActive: false });
  const lockedCheck = await request(authCheckApp)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${currentVersionOutdatedRoleToken}`);
  assert.equal(lockedCheck.status, 401);

  // changePasswordAndRevokeAll marks unused password_reset_tokens used, increments token_version, and revokes old access JWTs
  const pendingResetHash = hashToken('unused-reset-before-change-pw');
  await authModel.createPasswordResetToken({
    id: randomUUID(),
    userId: createdStaff.id,
    tokenHash: pendingResetHash,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });
  const staffRowBeforeChange = await authModel.findUserById(createdStaff.id);
  const preChangeAccessToken = await signAccessToken({
    userId: createdStaff.id,
    role: staffRowBeforeChange.role,
    tokenVersion: Number(staffRowBeforeChange.token_version ?? 0),
  });

  const changedOk = await authModel.changePasswordAndRevokeAll({
    userId: createdStaff.id,
    passwordHash: 'hash_v3',
  });
  assert.equal(changedOk, true);

  const pendingResetRowAfterChange = await authModel.findPasswordResetTokenByHash(pendingResetHash);
  assert.ok(pendingResetRowAfterChange.used_at);
  const staffRowAfterChange = await authModel.findUserById(createdStaff.id);
  assert.equal(
    Number(staffRowAfterChange.token_version),
    Number(staffRowBeforeChange.token_version) + 1,
  );

  const staleAccessAfterChange = await request(authCheckApp)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${preChangeAccessToken}`);
  assert.equal(staleAccessAfterChange.status, 401);
});

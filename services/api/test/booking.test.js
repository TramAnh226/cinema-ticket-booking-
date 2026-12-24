import '../src/openapi/extendZod.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { createBookingModel } from '../src/models/booking.model.js';
import { createOptionalCustomerActor } from '../src/middlewares/bookingAuth.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import { hashToken, signAccessToken } from '../src/services/token.service.js';
import {
  createPaymentClient,
  createPaymentIdempotencyKey,
} from '../src/services/payment.client.js';
import {
  createNotificationClient,
  createNotificationIdempotencyKey,
  defaultNotificationClient,
} from '../src/services/notification.client.js';

const HOLD_ID = '11111111-1111-4111-8111-111111111111';
const BOOKING_ID = '22222222-2222-4222-8222-222222222222';
const COMBO_ID = '33333333-3333-4333-8333-333333333333';
const CUSTOMER_ID = '44444444-4444-4444-8444-444444444444';

async function makeCustomerToken(role = ROLES.CUSTOMER) {
  return signAccessToken({
    userId: CUSTOMER_ID,
    role,
    cinemaIds: [],
  });
}

function createBookingTestApp({
  bookingModelOverrides = {},
  paymentClientOverrides = {},
  notificationClientOverrides = {},
  lookupRateLimitMax,
  bookingCreateRateLimitMax,
  bookingPaymentSessionRateLimitMax,
  bookingCancelRateLimitMax,
} = {}) {
  const bookingModel = {
    createBookingFromHold: vi.fn().mockResolvedValue({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'pending_payment',
      seatSubtotal: 150000,
      comboSubtotal: 130000,
      totalAmount: 280000,
      paymentUrl: 'https://payment.example.com/pay/demo-session',
      paymentExpiresAt: '2026-12-17T12:14:00.000Z',
    }),
    createOrReusePaymentSession: vi.fn().mockResolvedValue({
      created: false,
      data: {
        bookingId: BOOKING_ID,
        paymentUrl: 'https://payment.example.com/pay/demo-session',
        paymentExpiresAt: '2026-12-17T12:14:00.000Z',
      },
    }),
    lookupBooking: vi.fn().mockResolvedValue({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'confirmed',
      customer: {
        fullName: 'Ng*** A*',
        email: 'ng***@example.com',
        phone: '090***4567',
      },
    }),
    cancelBooking: vi.fn().mockResolvedValue({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'cancelled',
      canCancel: false,
      qrPayload: null,
    }),
    listCustomerBookings: vi.fn().mockResolvedValue({
      data: [
        {
          bookingId: BOOKING_ID,
          bookingCode: 'K7M4Q9XT2P',
          status: 'confirmed',
          totalAmount: 280000,
          createdAt: '2026-12-17T10:00:00.000Z',
          expiresAt: '2026-12-17T10:15:00.000Z',
          canCancel: true,
          seatCount: 2,
          seatLabels: ['A1', 'A2'],
          showtime: {
            id: HOLD_ID,
            movieTitle: 'Phim Test',
            posterUrl: null,
            cinemaName: 'CineVN Q1',
            screenName: 'Screen 1',
            startsAt: '2026-12-24T12:00:00.000Z',
            format: '2D',
          },
        },
      ],
      pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    }),
    getCustomerBookingById: vi.fn().mockResolvedValue({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'confirmed',
      qrPayload: 'K7M4Q9XT2P',
    }),
    ...bookingModelOverrides,
  };

  const paymentClient = {
    createSession: vi.fn(),
    ...paymentClientOverrides,
  };

  const notificationClient = {
    sendBookingCancelled: vi.fn().mockResolvedValue({ sent: true, accepted: true, emailLogId: 'log-1' }),
    ...notificationClientOverrides,
  };

  const validGuestHash = hashToken('valid-guest-token');
  const expiredGuestHash = hashToken('expired-guest-token');

  const guestSessionModel = {
    async findGuestSessionByHash(tokenHash) {
      if (tokenHash === validGuestHash) {
        return {
          id: 'gs-1',
          token_hash: tokenHash,
          expires_at: new Date(Date.now() + 20 * 60 * 1000),
        };
      }
      if (tokenHash === expiredGuestHash) {
        return {
          id: 'gs-2',
          token_hash: tokenHash,
          expires_at: new Date(Date.now() - 60 * 1000),
        };
      }
      return null;
    },
  };

  const rows = new Map();
  const makeIdemKey = (ownerKey, operation, idempotencyKey) =>
    `${ownerKey}::${operation}::${idempotencyKey}`;

  const idempotencyModel = {
    async acquire({
      ownerKey,
      operation,
      idempotencyKey,
      requestHash,
      lockToken,
      lockExpiresAt,
      expiresAt,
      now = new Date(),
    }) {
      const k = makeIdemKey(ownerKey, operation, idempotencyKey);
      const existing = rows.get(k);
      if (!existing || new Date(existing.expires_at).getTime() <= now.getTime()) {
        const record = {
          owner_key: ownerKey,
          operation,
          idempotency_key: idempotencyKey,
          request_hash: requestHash,
          status: 'processing',
          lock_token: lockToken,
          lock_expires_at: lockExpiresAt,
          response_status: null,
          response_body: null,
          response_headers: null,
          expires_at: expiresAt,
        };
        rows.set(k, record);
        return { outcome: 'acquired', record };
      }

      if (existing.request_hash !== requestHash) {
        return { outcome: 'reused_different_body' };
      }
      if (existing.status === 'completed') {
        return { outcome: 'replay', record: existing };
      }
      if (new Date(existing.lock_expires_at).getTime() > now.getTime()) {
        return { outcome: 'in_progress' };
      }

      existing.lock_token = lockToken;
      existing.lock_expires_at = lockExpiresAt;
      return { outcome: 'acquired', record: existing };
    },

    async recordInTransaction(
      _trx,
      { ownerKey, operation, idempotencyKey, lockToken, status, body, headers },
    ) {
      const row = rows.get(makeIdemKey(ownerKey, operation, idempotencyKey));
      if (!row || row.status !== 'processing' || row.lock_token !== lockToken) {
        throw new AppError(409, 'REQUEST_IN_PROGRESS', 'Khóa đã bị tiếp quản');
      }
      row.status = 'completed';
      row.response_status = status;
      row.response_body = body;
      row.response_headers = headers;
      return row;
    },

    async saveResult({ ownerKey, operation, idempotencyKey, lockToken, status, body, headers }) {
      const row = rows.get(makeIdemKey(ownerKey, operation, idempotencyKey));
      if (!row || row.lock_token !== lockToken) return false;
      const isSuccessStatus = status >= 200 && status < 300;
      const canUpdate =
        row.status === 'processing' ||
        (isSuccessStatus &&
          row.status === 'completed' &&
          row.response_status >= 200 &&
          row.response_status < 300);
      if (!canUpdate) return false;
      row.status = 'completed';
      row.response_status = status;
      row.response_body = body;
      if (headers) {
        row.response_headers = { ...(row.response_headers || {}), ...headers };
      }
      return true;
    },

    async releaseProcessing({ ownerKey, operation, idempotencyKey, lockToken }) {
      const k = makeIdemKey(ownerKey, operation, idempotencyKey);
      const row = rows.get(k);
      if (row && row.status === 'processing' && row.lock_token === lockToken) {
        rows.delete(k);
        return 1;
      }
      return 0;
    },
  };

  const optionalCustomerActor = createOptionalCustomerActor();

  const app = createApp({
    bookingModel,
    paymentClient,
    notificationClient,
    guestSessionModel,
    optionalCustomerActor,
    idempotencyModel,
    lookupRateLimitMax,
    bookingCreateRateLimitMax,
    bookingPaymentSessionRateLimitMax,
    bookingCancelRateLimitMax,
  });

  return { app, bookingModel, paymentClient, notificationClient };
}

describe('POST /api/v1/bookings', () => {
  it('enforces auth priority (JWT > X-Guest-Token), 401 on invalid/expired tokens, and 403 for non-customer roles', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const payload = {
      holdId: HOLD_ID,
      combos: [],
      expectedTotalAmount: 150000,
    };

    const unauth = await request(app)
      .post('/api/v1/bookings')
      .set('Idempotency-Key', randomUUID())
      .send(payload);
    expect(unauth.status).toBe(401);

    // Invalid JWT with valid X-Guest-Token must still return 401 INVALID_TOKEN (never downgrade)
    const invalidJwt = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', 'Bearer bad.jwt.token')
      .set('X-Guest-Token', 'valid-guest-token')
      .set('Idempotency-Key', randomUUID())
      .send(payload);
    expect(invalidJwt.status).toBe(401);
    expect(invalidJwt.body.error.code).toBe('INVALID_TOKEN');

    const expiredGuest = await request(app)
      .post('/api/v1/bookings')
      .set('X-Guest-Token', 'expired-guest-token')
      .set('Idempotency-Key', randomUUID())
      .send(payload);
    expect(expiredGuest.status).toBe(401);
    expect(expiredGuest.body.error.code).toBe('GUEST_TOKEN_EXPIRED');

    const staffToken = await makeCustomerToken(ROLES.STAFF);
    const staffRes = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${staffToken}`)
      .set('Idempotency-Key', randomUUID())
      .send(payload);
    expect(staffRes.status).toBe(403);
    expect(staffRes.body.error.code).toBe('FORBIDDEN');
    expect(bookingModel.createBookingFromHold).not.toHaveBeenCalled();
  });

  it('returns 400 on malformed JSON or missing/invalid Idempotency-Key and 422 on invalid body schema', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken();

    const malformed = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Content-Type', 'application/json')
      .send('{"holdId":');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('MALFORMED_JSON');

    const invalidBody = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ holdId: 'not-a-uuid', expectedTotalAmount: -1 });
    expect(invalidBody.status).toBe(422);
    expect(invalidBody.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidBody.body.error.details.fieldErrors).toBeTruthy();

    const missingKey = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ holdId: HOLD_ID, combos: [], expectedTotalAmount: 150000 });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('INVALID_IDEMPOTENCY_KEY');
    expect(bookingModel.createBookingFromHold).not.toHaveBeenCalled();
  });

  it('creates booking (201 + Location + Cache-Control: no-store) and replays/rejects Idempotency-Key reuse', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken();
    const idemKey = randomUUID();
    const payload = {
      holdId: HOLD_ID,
      combos: [{ comboId: COMBO_ID, quantity: 2 }],
      expectedTotalAmount: 280000,
    };

    const first = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);

    expect(first.status).toBe(201);
    expect(first.headers.location).toBe(`/api/v1/bookings/${BOOKING_ID}`);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(first.body.data.bookingCode).toBe('K7M4Q9XT2P');
    expect(bookingModel.createBookingFromHold).toHaveBeenCalledTimes(1);

    // Retry with identical key & body -> replay without re-running model
    const replay = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    expect(bookingModel.createBookingFromHold).toHaveBeenCalledTimes(1);

    // Same key with different body -> 422 IDEMPOTENCY_KEY_REUSED
    const reused = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idemKey)
      .send({ ...payload, expectedTotalAmount: 150000 });
    expect(reused.status).toBe(422);
    expect(reused.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('replays business 409 PRICE_CHANGED on same Idempotency-Key without re-invoking model', async () => {
    const priceChangedErr = new AppError(409, 'PRICE_CHANGED', 'Giá đã thay đổi', {
      seatSubtotal: 180000,
      comboSubtotal: 0,
      totalAmount: 180000,
    });
    const { app, bookingModel } = createBookingTestApp({
      bookingModelOverrides: {
        createBookingFromHold: vi.fn().mockRejectedValue(priceChangedErr),
      },
    });
    const idemKey = randomUUID();
    const payload = {
      holdId: HOLD_ID,
      guest: {
        fullName: 'Nguyễn An',
        email: 'an@example.com',
        phone: '0901234567',
      },
      combos: [],
      expectedTotalAmount: 150000,
    };

    const first = await request(app)
      .post('/api/v1/bookings')
      .set('X-Guest-Token', 'valid-guest-token')
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(first.status).toBe(409);
    expect(first.body.error.code).toBe('PRICE_CHANGED');
    expect(first.body.error.details.totalAmount).toBe(180000);

    const second = await request(app)
      .post('/api/v1/bookings')
      .set('X-Guest-Token', 'valid-guest-token')
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PRICE_CHANGED');
    expect(bookingModel.createBookingFromHold).toHaveBeenCalledTimes(1);
  });

  it('releases idempotency lock and does not replay 201 when commit fails with 500', async () => {
    const commitErr = new Error('Simulated commit failure');
    const createdBooking = {
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'pending_payment',
      seatSubtotal: 150000,
      comboSubtotal: 0,
      totalAmount: 150000,
      paymentUrl: null,
      paymentExpiresAt: null,
    };

    const createBookingFromHold = vi
      .fn()
      .mockImplementationOnce(async ({ idempotency }) => {
        expect(typeof idempotency.record).toBe('function');
        // Khi transaction rollback trước khi commit, khóa vẫn ở trạng thái processing và được release sau 500.
        throw commitErr;
      })
      .mockResolvedValueOnce(createdBooking);

    const { app } = createBookingTestApp({
      bookingModelOverrides: { createBookingFromHold },
    });
    const customerToken = await makeCustomerToken();
    const idemKey = randomUUID();
    const payload = {
      holdId: HOLD_ID,
      combos: [],
      expectedTotalAmount: 150000,
    };

    const failed = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(failed.status).toBe(500);

    // Retry cùng Idempotency-Key phải chạy lại model và tạo đơn mới, không replay 201 giả hay kẹt 409.
    const retried = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', idemKey)
      .send(payload);
    expect(retried.status).toBe(201);
    expect(retried.body.data.bookingId).toBe(BOOKING_ID);
    expect(createBookingFromHold).toHaveBeenCalledTimes(2);
  });

  it('wires defaultNotificationClient into cancelBooking when createApp() is called without overrides', async () => {
    const cancelBooking = vi.fn().mockResolvedValue({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      status: 'cancelled',
      canCancel: false,
      qrPayload: null,
    });
    const app = createApp({
      bookingModel: { cancelBooking },
    });
    const customerToken = await makeCustomerToken();

    const res = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({});
    expect(res.status).toBe(200);
    expect(cancelBooking).toHaveBeenCalledTimes(1);
    expect(cancelBooking.mock.calls[0][0].notificationClient).toBe(defaultNotificationClient);
  });
});

describe('POST /api/v1/bookings/:id/payment-sessions', () => {
  it('returns 200 when reusing active payment session and 201 when creating a new one', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken();

    const reused = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({});
    expect(reused.status).toBe(200);
    expect(reused.headers['cache-control']).toBe('no-store');
    expect(reused.body.data.paymentUrl).toBe('https://payment.example.com/pay/demo-session');

    bookingModel.createOrReusePaymentSession.mockResolvedValueOnce({
      created: true,
      data: {
        bookingId: BOOKING_ID,
        paymentUrl: 'https://payment.example.com/pay/new-session',
        paymentExpiresAt: '2026-12-17T12:20:00.000Z',
      },
    });

    const created = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
      .send({ contact: 'an@example.com' });
    expect(created.status).toBe(201);
    expect(created.body.data.paymentUrl).toBe('https://payment.example.com/pay/new-session');
    expect(bookingModel.createOrReusePaymentSession).toHaveBeenLastCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        contact: 'an@example.com',
        actor: expect.objectContaining({ type: 'guest' }),
      }),
    );
  });

  it('accepts requests with no body and no Content-Type header for logged-in Customer', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken();

    const res = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
      .set('Authorization', `Bearer ${customerToken}`);

    expect(res.status).toBe(200);
    expect(res.body.data.paymentUrl).toBe('https://payment.example.com/pay/demo-session');
    expect(bookingModel.createOrReusePaymentSession).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        contact: undefined,
        actor: expect.objectContaining({ type: 'customer', userId: CUSTOMER_ID }),
      }),
    );
  });

  it('validates :id UUID (400) and propagates 409 BOOKING_EXPIRED', async () => {
    const { app, bookingModel } = createBookingTestApp({
      bookingModelOverrides: {
        createOrReusePaymentSession: vi
          .fn()
          .mockRejectedValue(new AppError(409, 'BOOKING_EXPIRED', 'Đơn đã hết hạn')),
      },
    });

    const badId = await request(app)
      .post('/api/v1/bookings/not-a-uuid/payment-sessions')
      .send({});
    expect(badId.status).toBe(400);
    expect(bookingModel.createOrReusePaymentSession).not.toHaveBeenCalled();

    const expired = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
      .send({ contact: 'an@example.com' });
    expect(expired.status).toBe(409);
    expect(expired.body.error.code).toBe('BOOKING_EXPIRED');
  });
});

describe('POST /api/v1/bookings/lookup', () => {
  it('allows Guest lookup with contact and returns no-store response', async () => {
    const { app, bookingModel } = createBookingTestApp();

    const res = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({
        bookingCode: ' k7m4q9xt2p ',
        contact: 'nguyenan@example.com',
      });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');

    expect(res.body.data).toEqual(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        bookingCode: 'K7M4Q9XT2P',
        status: 'confirmed',
      }),
    );

    expect(bookingModel.lookupBooking).toHaveBeenCalledWith({
      actor: { type: 'guest', role: ROLES.GUEST },
      bookingCode: 'K7M4Q9XT2P',
      contact: 'nguyenan@example.com',
    });
  });

  it('allows Customer lookup with JWT and passes customer actor to model', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken();

    const res = await request(app)
      .post('/api/v1/bookings/lookup')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        bookingCode: 'K7M4Q9XT2P',
      });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');

    expect(bookingModel.lookupBooking).toHaveBeenCalledWith({
      actor: {
        type: 'customer',
        userId: CUSTOMER_ID,
        role: ROLES.CUSTOMER,
        ownerKey: `customer:${CUSTOMER_ID}`,
      },
      bookingCode: 'K7M4Q9XT2P',
      contact: undefined,
    });
  });

  it('returns flat fieldErrors on nested guest/combos validation errors (422)', async () => {
    const { app } = createBookingTestApp();
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('X-Guest-Token', 'valid-guest-token')
      .set('Idempotency-Key', randomUUID())
      .send({
        holdId: HOLD_ID,
        guest: { fullName: 'A', email: 'not-an-email', phone: '123' },
        combos: [{ comboId: COMBO_ID, quantity: 0 }],
        expectedTotalAmount: 150000,
      });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fieldErrors['guest.email']).toBeTruthy();
    expect(res.body.error.details.fieldErrors['guest.phone']).toBeTruthy();
    expect(res.body.error.details.fieldErrors['combos.0.quantity']).toBeTruthy();
  });

  it('enforces lookup rate limit with 429 RATE_LIMITED, Retry-After, and requestId', async () => {
    const { app } = createBookingTestApp({ lookupRateLimitMax: 2 });

    for (let i = 0; i < 2; i += 1) {
      const ok = await request(app)
        .post('/api/v1/bookings/lookup')
        .send({ bookingCode: 'K7M4Q9XT2P', contact: 'an@example.com' });
      expect(ok.status).toBe(200);
    }

    const blocked = await request(app)
      .post('/api/v1/bookings/lookup')
      .send({ bookingCode: 'K7M4Q9XT2P', contact: 'an@example.com' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.body.error.requestId).toBeTruthy();
    expect(blocked.headers['retry-after']).toBeTruthy();
  });
});

describe('Customer booking history, detail and cancel routes', () => {
  it('requires Customer JWT on GET /bookings/me and GET /bookings/:id', async () => {
    const { app, bookingModel } = createBookingTestApp();
    const customerToken = await makeCustomerToken(ROLES.CUSTOMER);
    const staffToken = await makeCustomerToken(ROLES.STAFF);

    expect((await request(app).get('/api/v1/bookings/me')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/bookings/me').set('Authorization', `Bearer ${staffToken}`)).status,
    ).toBe(403);

    const listRes = await request(app)
      .get('/api/v1/bookings/me?page=1&pageSize=10&status=confirmed')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.headers['cache-control']).toBe('no-store');
    expect(listRes.body.data).toHaveLength(1);
    expect(bookingModel.listCustomerBookings).toHaveBeenCalledWith({
      userId: CUSTOMER_ID,
      page: 1,
      pageSize: 10,
      status: 'confirmed',
    });

    const detailRes = await request(app)
      .get(`/api/v1/bookings/${BOOKING_ID}`)
      .set('Authorization', `Bearer ${customerToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.headers['cache-control']).toBe('no-store');
    expect(detailRes.body.data.qrPayload).toBe('K7M4Q9XT2P');
  });

  it('cancels booking for Customer or Guest and forwards notificationClient', async () => {
    const { app, bookingModel, notificationClient } = createBookingTestApp();
    const customerToken = await makeCustomerToken(ROLES.CUSTOMER);

    const guestCancel = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
      .send({ contact: 'guest@example.com' });
    expect(guestCancel.status).toBe(200);
    expect(guestCancel.headers['cache-control']).toBe('no-store');
    expect(bookingModel.cancelBooking).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        contact: 'guest@example.com',
        notificationClient,
        actor: expect.objectContaining({ type: 'guest' }),
      }),
    );

    const customerCancel = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({});
    expect(customerCancel.status).toBe(200);
  });
});

describe('Payment & Notification UUID v5 Idempotency-Key and retry contracts', () => {
  it('generates deterministic RFC 4122 UUID v5 keys for Payment attempts and Notification templates', () => {
    const payAttempt1A = createPaymentIdempotencyKey(BOOKING_ID, 1);
    const payAttempt1B = createPaymentIdempotencyKey(BOOKING_ID, 1);
    const payAttempt2 = createPaymentIdempotencyKey(BOOKING_ID, 2);

    expect(payAttempt1A).toBe(payAttempt1B);
    expect(payAttempt1A).not.toBe(payAttempt2);
    expect(payAttempt1A).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );

    const notifyCancelA = createNotificationIdempotencyKey(BOOKING_ID, 'booking-cancelled');
    const notifyCancelB = createNotificationIdempotencyKey(BOOKING_ID, 'booking-cancelled');
    const notifyTicket = createNotificationIdempotencyKey(BOOKING_ID, 'ticket-issued');

    expect(notifyCancelA).toBe(notifyCancelB);
    expect(notifyCancelA).not.toBe(notifyTicket);
    expect(notifyCancelA).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('sends bookingRef=bookingId, bookingCode, VND currency, and /lookup?bookingCode returnUrl to Payment Service', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        sessionId: randomUUID(),
        paymentUrl: 'https://payment.example.com/pay/abc',
        expiresAt: '2026-12-17T12:14:00.000Z',
      }),
    });
    const client = createPaymentClient({
      baseUrl: 'http://payment:4001',
      apiKey: 'test-key',
      clientOrigin: 'http://localhost:5173',
      fetchImpl,
    });

    const idemKey = createPaymentIdempotencyKey(BOOKING_ID, 1);
    const expiresAt = '2026-12-17T12:14:00.000Z';
    const result = await client.createSession({
      bookingId: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      amount: 280000,
      expiresAt,
      idempotencyKey: idemKey,
      requestId: 'req-123',
    });

    expect(result?.paymentUrl).toBe('https://payment.example.com/pay/abc');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('http://payment:4001/api/v1/payments/sessions');
    expect(init.headers['Idempotency-Key']).toBe(idemKey);
    expect(JSON.parse(init.body)).toEqual({
      bookingRef: BOOKING_ID,
      bookingCode: 'K7M4Q9XT2P',
      amount: 280000,
      currency: 'VND',
      returnUrl: 'http://localhost:5173/lookup?bookingCode=K7M4Q9XT2P',
      expiresAt,
    });
  });

  it('retries sendBookingCancelled on 500 with identical UUID v5 Idempotency-Key and skips retry on 422', async () => {
    const { generateKeyPairSync } = await import('node:crypto');
    const { privateKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const fetchRetry = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({ accepted: true, emailLogId: 'mail-log-99' }),
      });

    const client = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => privateKey,
      fetchImpl: fetchRetry,
      retryDelaysMs: [0, 0, 0],
    });

    const res = await client.sendBookingCancelled({
      bookingId: BOOKING_ID,
      to: 'guest@example.com',
      data: {
        fullName: 'Nguyễn An',
        bookingCode: 'K7M4Q9XT2P',
        movieTitle: 'Phim Test',
        startsAt: '2026-12-24T12:00:00.000Z',
        seats: ['A1', 'A2'],
        cancelledAt: '2026-12-17T10:00:00.000Z',
      },
      requestId: 'req-cancel-1',
    });

    expect(res).toEqual({ sent: true, accepted: true, emailLogId: 'mail-log-99' });
    expect(fetchRetry).toHaveBeenCalledTimes(2);
    const expectedKey = createNotificationIdempotencyKey(BOOKING_ID, 'booking-cancelled');
    expect(fetchRetry.mock.calls[0][1].headers['Idempotency-Key']).toBe(expectedKey);
    expect(fetchRetry.mock.calls[1][1].headers['Idempotency-Key']).toBe(expectedKey);

    const fetch422 = vi.fn().mockResolvedValue({ ok: false, status: 422 });
    const client422 = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => privateKey,
      fetchImpl: fetch422,
      retryDelaysMs: [0, 0, 0],
    });
    const badRes = await client422.sendBookingCancelled({
      bookingId: BOOKING_ID,
      to: 'guest@example.com',
      data: { bookingCode: 'K7M4Q9XT2P', seats: ['A1'] },
    });
    expect(badRes).toEqual({ sent: false, status: 422 });
    expect(fetch422).toHaveBeenCalledTimes(1);
  });

  it('queues booking-cancelled email without blocking when notification is slow, retries in background, and handles errors safely', async () => {
    const { generateKeyPairSync } = await import('node:crypto');
    const { privateKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    let releaseFirstAttempt;
    let firstAttemptStartedResolve;
    const firstAttemptStarted = new Promise((resolve) => {
      firstAttemptStartedResolve = resolve;
    });

    const slowFetch = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            firstAttemptStartedResolve();
            releaseFirstAttempt = () => resolve({ ok: false, status: 503 });
          }),
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 202,
        json: async () => ({ accepted: true, emailLogId: 'mail-queued-1' }),
      });

    const client = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => privateKey,
      fetchImpl: slowFetch,
      retryDelaysMs: [0, 0, 0],
    });

    const queued = client.enqueueBookingCancelled({
      bookingId: BOOKING_ID,
      to: 'guest@example.com',
      data: { bookingCode: 'K7M4Q9XT2P', seats: ['A1'] },
      requestId: 'req-queued-1',
    });

    // enqueue trả ngay lập tức trước khi fetch hoàn tất.
    expect(queued.queued).toBe(true);
    expect(client.getPendingCount()).toBe(1);
    expect(slowFetch).toHaveBeenCalledTimes(0);

    await firstAttemptStarted;
    expect(slowFetch).toHaveBeenCalledTimes(1);
    expect(client.getPendingCount()).toBe(1);

    releaseFirstAttempt();
    await client.flushPendingNotifications();

    const result = await queued.promise;
    expect(result).toEqual({ sent: true, accepted: true, emailLogId: 'mail-queued-1' });
    expect(slowFetch).toHaveBeenCalledTimes(2);
    expect(client.getPendingCount()).toBe(0);

    const expectedKey = createNotificationIdempotencyKey(BOOKING_ID, 'booking-cancelled');
    expect(slowFetch.mock.calls[0][1].headers['Idempotency-Key']).toBe(expectedKey);
    expect(slowFetch.mock.calls[1][1].headers['Idempotency-Key']).toBe(expectedKey);

    // Lỗi mạng liên tiếp và lỗi ký token đều không gây unhandled rejection.
    const failingClient = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => privateKey,
      fetchImpl: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      retryDelaysMs: [0, 0, 0],
    });
    const failedQueued = failingClient.enqueueBookingCancelled({
      bookingId: BOOKING_ID,
      to: 'guest@example.com',
      data: { bookingCode: 'K7M4Q9XT2P', seats: ['A1'] },
      requestId: 'req-queued-fail',
    });
    await failingClient.flushPendingNotifications();
    expect(await failedQueued.promise).toEqual({ sent: false });
    expect(failingClient.getPendingCount()).toBe(0);

    const badKeyClient = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => 'not-a-valid-pem-key',
      fetchImpl: vi.fn(),
      retryDelaysMs: [0, 0, 0],
    });
    const badKeyRes = await badKeyClient.sendBookingCancelled({
      bookingId: BOOKING_ID,
      to: 'guest@example.com',
      data: { bookingCode: 'K7M4Q9XT2P', seats: ['A1'] },
    });
    expect(badKeyRes).toEqual({ sent: false });
  });
});

describe('cancelBooking decouples HTTP response from slow or failing notification delivery', () => {
  function createCancelMockKnex() {
    const showtimeStartsAt = new Date(Date.now() + 5 * 60 * 60 * 1000);
    const cancelledAt = new Date();
    const showtimeId = '55555555-5555-4555-8555-555555555555';

    const makeDetailQuery = () => ({
      join: vi.fn().mockReturnThis(),
      leftJoin: vi.fn().mockReturnThis(),
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      first: vi.fn().mockResolvedValue({
        bookingId: BOOKING_ID,
        bookingCode: 'K7M4Q9XT2P',
        userId: CUSTOMER_ID,
        status: 'cancelled',
        seatSubtotal: 80000,
        comboSubtotal: 0,
        totalAmount: 80000,
        paymentSessionStatus: null,
        paymentUrl: null,
        paymentExpiresAt: null,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        cancelledAt,
        checkedInAt: null,
        createdAt: new Date(),
        guestName: null,
        guestEmail: null,
        guestPhone: null,
        userFullName: 'Nguyễn Văn A',
        userEmail: 'customer@example.com',
        userPhone: '0901234567',
        showtimeId,
        startsAt: showtimeStartsAt,
        endsAt: new Date(showtimeStartsAt.getTime() + 2 * 60 * 60 * 1000),
        format: '2D',
        movieId: '66666666-6666-4666-8666-666666666666',
        movieTitle: 'Phim Test',
        posterUrl: null,
        cinemaId: '77777777-7777-4777-8777-777777777777',
        cinemaName: 'CineVN Q1',
        cinemaAddress: '123 Lê Lợi',
        screenId: '88888888-8888-4888-8888-888888888888',
        screenName: 'Screen 1',
      }),
    });

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: showtimeId,
            starts_at: showtimeStartsAt,
          }),
        };
      }
      if (table === 'bookings') {
        return {
          where: vi.fn().mockReturnThis(),
          whereIn: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: BOOKING_ID,
            showtime_id: showtimeId,
            user_id: CUSTOMER_ID,
            status: 'confirmed',
            guest_email: null,
            guest_name: null,
          }),
          update: vi.fn().mockReturnThis(),
          returning: vi.fn().mockResolvedValue([{ id: BOOKING_ID, status: 'cancelled' }]),
        };
      }
      if (table === 'booking_seats') {
        return {
          where: vi.fn().mockReturnThis(),
          update: vi.fn().mockResolvedValue(1),
        };
      }
      if (table === 'bookings as b') {
        return makeDetailQuery();
      }
      if (table === 'booking_seats as bs') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockReturnThis(),
          then: (resolve) =>
            resolve([
              {
                id: '99999999-9999-4999-8999-999999999999',
                rowLabel: 'A',
                colNumber: 1,
                seatType: 'standard',
                seatPrice: 80000,
              },
            ]),
        };
      }
      if (table === 'booking_combos as bc') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockResolvedValue([]),
        };
      }
      if (table === 'users') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            email: 'customer@example.com',
            full_name: 'Nguyễn Văn A',
          }),
        };
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: BOOKING_ID,
            showtime_id: showtimeId,
            user_id: CUSTOMER_ID,
            guest_email: null,
            guest_phone: null,
          }),
        };
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (callback) => callback(trx));

    return conn;
  }

  it('returns cancelled booking immediately while slow notification is still pending and finishes delivery in background', async () => {
    const { generateKeyPairSync } = await import('node:crypto');
    const { privateKey } = generateKeyPairSync('ed25519', {
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    let notificationFinished = false;
    let releaseNotification;
    let fetchStartedResolve;
    const fetchStarted = new Promise((resolve) => {
      fetchStartedResolve = resolve;
    });
    const fetchImpl = vi.fn(
      () =>
        new Promise((resolve) => {
          fetchStartedResolve();
          releaseNotification = () => {
            notificationFinished = true;
            resolve({
              ok: true,
              status: 202,
              json: async () => ({ accepted: true, emailLogId: 'mail-bg-1' }),
            });
          };
        }),
    );

    const notificationClient = createNotificationClient({
      baseUrl: 'http://notification:4002',
      getPrivateKeyPem: () => privateKey,
      fetchImpl,
      retryDelaysMs: [0, 0, 0],
    });

    const bookingModel = createBookingModel(createCancelMockKnex());
    const detail = await bookingModel.cancelBooking({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      notificationClient,
      requestId: 'req-slow-cancel',
    });

    // cancelBooking phải trả về ngay dù Notification Service chưa phản hồi.
    expect(detail.status).toBe('cancelled');
    expect(notificationFinished).toBe(false);
    expect(notificationClient.getPendingCount()).toBe(1);

    // Chờ luồng nền bắt đầu gọi fetch rồi giải phóng response.
    await fetchStarted;
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    releaseNotification();
    await notificationClient.flushPendingNotifications();

    expect(notificationFinished).toBe(true);
    expect(notificationClient.getPendingCount()).toBe(0);
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body.template).toBe('booking-cancelled');
    expect(body.to).toBe('customer@example.com');
    expect(body.data.seats).toEqual(['A1']);
  });

  it('returns cancelled booking cleanly when notificationClient throws synchronously or rejects asynchronously', async () => {
    const bookingModel = createBookingModel(createCancelMockKnex());

    const syncThrowClient = {
      enqueueBookingCancelled: vi.fn(() => {
        throw new Error('Queue unavailable');
      }),
    };
    const res1 = await bookingModel.cancelBooking({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      notificationClient: syncThrowClient,
      requestId: 'req-sync-throw',
    });
    expect(res1.status).toBe('cancelled');
    expect(syncThrowClient.enqueueBookingCancelled).toHaveBeenCalledTimes(1);

    const asyncRejectClient = {
      sendBookingCancelled: vi.fn().mockRejectedValue(new Error('Notification Service 503')),
    };
    const res2 = await bookingModel.cancelBooking({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      notificationClient: asyncRejectClient,
      requestId: 'req-async-reject',
    });
    expect(res2.status).toBe('cancelled');

    // Cho phép callback setImmediate chạy và xác nhận không bị unhandled rejection.
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(asyncRejectClient.sendBookingCancelled).toHaveBeenCalledTimes(1);
  });
});

describe('Booking endpoint dedicated rate limits and payment session guards', () => {
  it('enforces dedicated rate limit on POST /api/v1/bookings with 429 RATE_LIMITED and Retry-After', async () => {
    const { app } = createBookingTestApp({ bookingCreateRateLimitMax: 2 });
    const customerToken = await makeCustomerToken();

    for (let i = 0; i < 2; i += 1) {
      const res = await request(app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${customerToken}`)
        .set('Idempotency-Key', randomUUID())
        .send({ holdId: HOLD_ID, combos: [], expectedTotalAmount: 150000 });
      expect(res.status).toBe(201);
    }

    const blocked = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', `Bearer ${customerToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({ holdId: HOLD_ID, combos: [], expectedTotalAmount: 150000 });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeTruthy();
  });

  it('enforces dedicated rate limits on POST /bookings/:id/payment-sessions and POST /bookings/:id/cancel', async () => {
    const { app } = createBookingTestApp({
      bookingPaymentSessionRateLimitMax: 2,
      bookingCancelRateLimitMax: 2,
    });

    for (let i = 0; i < 2; i += 1) {
      const payOk = await request(app)
        .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
        .send({ contact: 'guest@example.com' });
      expect(payOk.status).toBe(200);

      const cancelOk = await request(app)
        .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
        .send({ contact: 'guest@example.com' });
      expect(cancelOk.status).toBe(200);
    }

    const payBlocked = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/payment-sessions`)
      .send({ contact: 'guest@example.com' });
    expect(payBlocked.status).toBe(429);
    expect(payBlocked.body.error.code).toBe('RATE_LIMITED');
    expect(payBlocked.headers['retry-after']).toBeTruthy();

    const cancelBlocked = await request(app)
      .post(`/api/v1/bookings/${BOOKING_ID}/cancel`)
      .send({ contact: 'guest@example.com' });
    expect(cancelBlocked.status).toBe(429);
    expect(cancelBlocked.body.error.code).toBe('RATE_LIMITED');
    expect(cancelBlocked.headers['retry-after']).toBeTruthy();
  });

  it('hides paymentUrl/paymentExpiresAt in getCustomerBookingById when session is expired or past paymentExpiresAt', async () => {
    const showtimeStartsAt = new Date(Date.now() + 5 * 60 * 60 * 1000);
    let sessionStatus = 'expired';
    let paymentExpiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({ id: BOOKING_ID, user_id: CUSTOMER_ID }),
        };
      }
      if (table === 'bookings as b') {
        return {
          join: vi.fn().mockReturnThis(),
          leftJoin: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({
            bookingId: BOOKING_ID,
            bookingCode: 'K7M4Q9XT2P',
            userId: CUSTOMER_ID,
            status: 'pending_payment',
            seatSubtotal: 80000,
            comboSubtotal: 0,
            totalAmount: 80000,
            paymentSessionStatus: sessionStatus,
            paymentUrl: 'https://payment.example.com/pay/stale',
            paymentExpiresAt,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            cancelledAt: null,
            checkedInAt: null,
            createdAt: new Date(),
            guestName: null,
            guestEmail: null,
            guestPhone: null,
            userFullName: 'Nguyễn Văn A',
            userEmail: 'customer@example.com',
            userPhone: '0901234567',
            showtimeId: '55555555-5555-4555-8555-555555555555',
            startsAt: showtimeStartsAt,
            endsAt: new Date(showtimeStartsAt.getTime() + 2 * 60 * 60 * 1000),
            format: '2D',
            movieId: '66666666-6666-4666-8666-666666666666',
            movieTitle: 'Phim Test',
            posterUrl: null,
            cinemaId: '77777777-7777-4777-8777-777777777777',
            cinemaName: 'CineVN Q1',
            cinemaAddress: '123 Lê Lợi',
            screenId: '88888888-8888-4888-8888-888888888888',
            screenName: 'Screen 1',
          })),
        };
      }
      if (table === 'booking_seats as bs') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockReturnThis(),
          then: (resolve) => resolve([]),
        };
      }
      if (table === 'booking_combos as bc') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockResolvedValue([]),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });

    const bookingModel = createBookingModel(conn);

    // Case 1: paymentSessionStatus = 'expired' -> ẩn paymentUrl
    const expiredStatusDetail = await bookingModel.getCustomerBookingById({
      bookingId: BOOKING_ID,
      userId: CUSTOMER_ID,
    });
    expect(expiredStatusDetail.paymentUrl).toBeNull();
    expect(expiredStatusDetail.paymentExpiresAt).toBeNull();

    // Case 2: paymentSessionStatus = 'pending' nhưng paymentExpiresAt <= now -> ẩn paymentUrl
    sessionStatus = 'pending';
    paymentExpiresAt = new Date(Date.now() - 60 * 1000);
    const pastExpiryDetail = await bookingModel.getCustomerBookingById({
      bookingId: BOOKING_ID,
      userId: CUSTOMER_ID,
    });
    expect(pastExpiryDetail.paymentUrl).toBeNull();
    expect(pastExpiryDetail.paymentExpiresAt).toBeNull();

    // Case 3: paymentSessionStatus = 'pending' và paymentExpiresAt > now -> trả paymentUrl
    paymentExpiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const activeDetail = await bookingModel.getCustomerBookingById({
      bookingId: BOOKING_ID,
      userId: CUSTOMER_ID,
    });
    expect(activeDetail.paymentUrl).toBe('https://payment.example.com/pay/stale');
    expect(activeDetail.paymentExpiresAt).toBe(paymentExpiresAt.toISOString());
  });

  it('prevents a stale createOrReusePaymentSession attempt from overwriting a newer attempt paymentUrl', async () => {
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const bookingRow = {
      id: BOOKING_ID,
      booking_code: 'K7M4Q9XT2P',
      showtime_id: showtimeId,
      user_id: CUSTOMER_ID,
      guest_email: null,
      guest_phone: null,
      status: 'pending_payment',
      total_amount: 150000,
      payment_attempt_count: 1,
      payment_session_id: '11111111-1111-4111-8111-111111111110',
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    };
    const showtimeRow = {
      id: showtimeId,
      status: 'on_sale',
      starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000),
    };

    const makeBookingsQuery = () => {
      let whereFilter = {};
      let requireNullSession = false;
      const query = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn((filter) => {
          if (filter && typeof filter === 'object') {
            whereFilter = { ...whereFilter, ...filter };
          }
          return query;
        }),
        whereNull: vi.fn((col) => {
          if (col === 'payment_session_id') requireNullSession = true;
          return query;
        }),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn(async () => ({ ...bookingRow })),
        update: vi.fn((patch) => {
          const matchesWhere = Object.entries(whereFilter).every(
            ([key, val]) => bookingRow[key] === val,
          );
          const canApply =
            matchesWhere && (!requireNullSession || bookingRow.payment_session_id === null);
          if (canApply) {
            Object.assign(bookingRow, patch);
          }
          const resultRows = canApply ? [{ ...bookingRow }] : [];
          return {
            returning: vi.fn().mockResolvedValue(resultRows),
            then: (resolve) => resolve(resultRows.length),
          };
        }),
      };
      return query;
    };

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...showtimeRow })),
        };
      }
      if (table === 'bookings') return makeBookingsQuery();
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') return makeBookingsQuery();
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    const newerExpiresAt = new Date(Date.now() + 9 * 60 * 1000);
    const paymentClient = {
      createSession: vi.fn(async () => {
        // Giả lập attempt #3 đã chạy nhanh hơn và ghi payment_url mới trước khi attempt #2 trả về.
        bookingRow.payment_attempt_count = 3;
        bookingRow.payment_session_id = '33333333-3333-4333-8333-333333333333';
        bookingRow.payment_session_status = 'pending';
        bookingRow.payment_url = 'https://payment.example.com/pay/attempt-3';
        bookingRow.payment_expires_at = newerExpiresAt;

        return {
          sessionId: '22222222-2222-4222-8222-222222222220',
          paymentUrl: 'https://payment.example.com/pay/stale-attempt-2',
          expiresAt: new Date(Date.now() + 8 * 60 * 1000).toISOString(),
        };
      }),
    };

    const bookingModel = createBookingModel(conn);
    const res = await bookingModel.createOrReusePaymentSession({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      paymentClient,
      requestId: 'req-stale-attempt',
    });

    // Không bị ghi đè bởi attempt #2 chậm; tái sử dụng link mới nhất của attempt #3.
    expect(bookingRow.payment_url).toBe('https://payment.example.com/pay/attempt-3');
    expect(res.created).toBe(false);
    expect(res.data.paymentUrl).toBe('https://payment.example.com/pay/attempt-3');
  });
});

describe('createOrReusePaymentSession serializes concurrent requests per booking', () => {
  it('calls paymentClient.createSession only once when two retry requests arrive concurrently for the same booking', async () => {
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const bookingRow = {
      id: BOOKING_ID,
      booking_code: 'K7M4Q9XT2P',
      showtime_id: showtimeId,
      user_id: CUSTOMER_ID,
      guest_email: null,
      guest_phone: null,
      status: 'pending_payment',
      total_amount: 150000,
      payment_attempt_count: 1,
      payment_session_id: '11111111-1111-4111-8111-111111111110',
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    };
    const showtimeRow = {
      id: showtimeId,
      status: 'on_sale',
      starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000),
    };

    const makeBookingsQuery = () => {
      let requireNullSession = false;
      const query = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        whereNull: vi.fn((col) => {
          if (col === 'payment_session_id') requireNullSession = true;
          return query;
        }),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn(async () => ({ ...bookingRow })),
        update: vi.fn((patch) => {
          const canApply = !requireNullSession || bookingRow.payment_session_id === null;
          if (canApply) {
            Object.assign(bookingRow, patch);
          }
          const resultRows = canApply ? [{ ...bookingRow }] : [];
          return {
            returning: vi.fn().mockResolvedValue(resultRows),
            then: (resolve) => resolve(resultRows.length),
          };
        }),
      };
      return query;
    };

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...showtimeRow })),
        };
      }
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    let releasePaymentCall;
    const paymentClient = {
      createSession: vi.fn(
        () =>
          new Promise((resolve) => {
            releasePaymentCall = () =>
              resolve({
                sessionId: '99999999-9999-4999-8999-999999999999',
                paymentUrl: 'https://payment.example.com/pay/serialized-session-2',
                expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
              });
          }),
      ),
    };

    const bookingModel = createBookingModel(conn);
    const p1 = bookingModel.createOrReusePaymentSession({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      paymentClient,
      requestId: 'req-concurrent-1',
    });
    const p2 = bookingModel.createOrReusePaymentSession({
      bookingId: BOOKING_ID,
      actor: { type: 'customer', userId: CUSTOMER_ID },
      paymentClient,
      requestId: 'req-concurrent-2',
    });

    await vi.waitFor(() => {
      expect(typeof releasePaymentCall).toBe('function');
    });
    // Trong lúc request 1 đang gọi Payment, request 2 phải chờ lock chứ không gọi Payment lần 2
    expect(paymentClient.createSession).toHaveBeenCalledTimes(1);

    releasePaymentCall();
    const [r1, r2] = await Promise.all([p1, p2]);

    expect(paymentClient.createSession).toHaveBeenCalledTimes(1);
    expect(r1.created).toBe(true);
    expect(r2.created).toBe(false);
    expect(r1.data.paymentUrl).toBe('https://payment.example.com/pay/serialized-session-2');
    expect(r2.data.paymentUrl).toBe(r1.data.paymentUrl);
    expect(bookingRow.payment_attempt_count).toBe(2);
  });

  it('rejects createOrReusePaymentSession with 409 BOOKING_NOT_PAYABLE (and never returns orphaned paymentUrl) if booking is cancelled while createSession is in-flight', async () => {
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const bookingRow = {
      id: BOOKING_ID,
      booking_code: 'K7M4Q9XT2P',
      showtime_id: showtimeId,
      user_id: CUSTOMER_ID,
      guest_email: null,
      guest_phone: null,
      status: 'pending_payment',
      total_amount: 150000,
      payment_attempt_count: 1,
      payment_session_id: '11111111-1111-4111-8111-111111111110',
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    };
    const showtimeRow = {
      id: showtimeId,
      status: 'on_sale',
      starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000),
    };

    const makeBookingsQuery = () => {
      let whereFilter = {};
      let requireNullSession = false;
      const query = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn((filter) => {
          if (filter && typeof filter === 'object') {
            whereFilter = { ...whereFilter, ...filter };
          }
          return query;
        }),
        whereNull: vi.fn((col) => {
          if (col === 'payment_session_id') requireNullSession = true;
          return query;
        }),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn(async () => ({ ...bookingRow })),
        update: vi.fn((patch) => {
          const matchesWhere = Object.entries(whereFilter).every(
            ([key, val]) => bookingRow[key] === val,
          );
          const canApply =
            matchesWhere && (!requireNullSession || bookingRow.payment_session_id === null);
          if (canApply) {
            Object.assign(bookingRow, patch);
          }
          const resultRows = canApply ? [{ ...bookingRow }] : [];
          return {
            returning: vi.fn().mockResolvedValue(resultRows),
            then: (resolve) => resolve(resultRows.length),
          };
        }),
      };
      return query;
    };

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...showtimeRow })),
        };
      }
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    const cancelSession = vi.fn().mockResolvedValue(undefined);
    const paymentClient = {
      createSession: vi.fn(async () => {
        // Giả lập đơn bị hủy trong lúc Payment Service đang xử lý.
        bookingRow.status = 'cancelled';
        return {
          sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          paymentUrl: 'https://payment.example.com/pay/orphaned-session',
          expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
        };
      }),
      cancelSession,
    };

    const bookingModel = createBookingModel(conn);
    await expect(
      bookingModel.createOrReusePaymentSession({
        bookingId: BOOKING_ID,
        actor: { type: 'customer', userId: CUSTOMER_ID },
        paymentClient,
        requestId: 'req-race-cancel',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'BOOKING_NOT_PAYABLE',
    });

    expect(bookingRow.payment_url).toBeNull();
    expect(bookingRow.payment_session_id).toBeNull();
    expect(cancelSession).toHaveBeenCalledWith({
      sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      bookingId: BOOKING_ID,
      requestId: 'req-race-cancel',
    });
  });

  it('rejects createOrReusePaymentSession with 409 BOOKING_EXPIRED if booking expires while createSession is in-flight', async () => {
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const bookingRow = {
      id: BOOKING_ID,
      booking_code: 'K7M4Q9XT2P',
      showtime_id: showtimeId,
      user_id: CUSTOMER_ID,
      guest_email: null,
      guest_phone: null,
      status: 'pending_payment',
      total_amount: 150000,
      payment_attempt_count: 1,
      payment_session_id: '11111111-1111-4111-8111-111111111110',
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
      expires_at: new Date(Date.now() + 10 * 60 * 1000),
    };
    const showtimeRow = {
      id: showtimeId,
      status: 'on_sale',
      starts_at: new Date(Date.now() + 3 * 60 * 60 * 1000),
    };

    const makeBookingsQuery = () => {
      let whereFilter = {};
      let requireNullSession = false;
      const query = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn((filter) => {
          if (filter && typeof filter === 'object') {
            whereFilter = { ...whereFilter, ...filter };
          }
          return query;
        }),
        whereNull: vi.fn((col) => {
          if (col === 'payment_session_id') requireNullSession = true;
          return query;
        }),
        forUpdate: vi.fn().mockReturnThis(),
        first: vi.fn(async () => ({ ...bookingRow })),
        update: vi.fn((patch) => {
          const matchesWhere = Object.entries(whereFilter).every(
            ([key, val]) => bookingRow[key] === val,
          );
          const canApply =
            matchesWhere && (!requireNullSession || bookingRow.payment_session_id === null);
          if (canApply) {
            Object.assign(bookingRow, patch);
          }
          const resultRows = canApply ? [{ ...bookingRow }] : [];
          return {
            returning: vi.fn().mockResolvedValue(resultRows),
            then: (resolve) => resolve(resultRows.length),
          };
        }),
      };
      return query;
    };

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...showtimeRow })),
        };
      }
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    const paymentClient = {
      createSession: vi.fn(async () => {
        bookingRow.status = 'expired';
        return {
          sessionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          paymentUrl: 'https://payment.example.com/pay/expired-orphan',
          expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
        };
      }),
    };

    const bookingModel = createBookingModel(conn);
    await expect(
      bookingModel.createOrReusePaymentSession({
        bookingId: BOOKING_ID,
        actor: { type: 'customer', userId: CUSTOMER_ID },
        paymentClient,
        requestId: 'req-race-expired',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'BOOKING_EXPIRED',
    });

    expect(bookingRow.payment_url).toBeNull();
    expect(bookingRow.payment_session_id).toBeNull();
  });

  it('does not leak orphaned paymentUrl in createBookingFromHold if booking is cancelled while initial createSession is in-flight', async () => {
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const screenId = '66666666-6666-4666-8666-666666666666';
    const seatId = '77777777-7777-4777-8777-777777777777';
    let bookingRow = null;

    const makeBookingsQuery = () => {
      let whereFilter = {};
      let requireNullSession = false;
      const query = {
        select: vi.fn().mockReturnThis(),
        where: vi.fn((filter) => {
          if (filter && typeof filter === 'object') {
            whereFilter = { ...whereFilter, ...filter };
          }
          return query;
        }),
        whereNull: vi.fn((col) => {
          if (col === 'payment_session_id') requireNullSession = true;
          return query;
        }),
        first: vi.fn(async () => (bookingRow ? { ...bookingRow } : null)),
        insert: vi.fn((row) => {
          bookingRow = {
            id: BOOKING_ID,
            payment_session_id: null,
            payment_session_status: null,
            payment_url: null,
            payment_expires_at: null,
            ...row,
          };
          return {
            returning: vi.fn().mockResolvedValue([{ ...bookingRow }]),
          };
        }),
        update: vi.fn((patch) => {
          const matchesWhere =
            bookingRow &&
            Object.entries(whereFilter).every(([key, val]) => bookingRow[key] === val);
          const canApply =
            Boolean(matchesWhere) && (!requireNullSession || bookingRow.payment_session_id === null);
          if (canApply) {
            Object.assign(bookingRow, patch);
          }
          const resultRows = canApply ? [{ ...bookingRow }] : [];
          return {
            returning: vi.fn().mockResolvedValue(resultRows),
            then: (resolve) => resolve(resultRows.length),
          };
        }),
      };
      return query;
    };

    const trx = vi.fn((table) => {
      if (table === 'seat_holds') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: HOLD_ID,
            showtime_id: showtimeId,
            user_id: CUSTOMER_ID,
            status: 'active',
            expires_at: new Date(Date.now() + 10 * 60 * 1000),
          }),
          update: vi.fn().mockResolvedValue(1),
        };
      }
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: showtimeId,
            screen_id: screenId,
            format: '2D',
            status: 'on_sale',
            starts_at: new Date(Date.now() + 4 * 60 * 60 * 1000),
          }),
        };
      }
      if (table === 'screens as sc') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({ screenActive: true, cinemaActive: true }),
        };
      }
      if (table === 'seat_hold_items as shi') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockReturnThis(),
          then: (resolve) =>
            resolve([{ id: seatId, seatType: 'standard', isActive: true }]),
        };
      }
      if (table === 'pricing_rules') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            basePrice: 80000,
            formatSurcharge: 0,
            vipMultiplier: 1.25,
            coupleMultiplier: 2,
          }),
        };
      }
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      if (table === 'booking_seats') {
        return {
          insert: vi.fn().mockResolvedValue(undefined),
        };
      }
      if (table === 'seat_hold_items') {
        return {
          where: vi.fn().mockReturnThis(),
          delete: vi.fn().mockResolvedValue(1),
        };
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return makeBookingsQuery();
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    const cancelSession = vi.fn().mockResolvedValue(undefined);
    const paymentClient = {
      createSession: vi.fn(async () => {
        bookingRow.status = 'cancelled';
        return {
          sessionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          paymentUrl: 'https://payment.example.com/pay/initial-orphan',
          expiresAt: new Date(Date.now() + 9 * 60 * 1000).toISOString(),
        };
      }),
      cancelSession,
    };

    const bookingModel = createBookingModel(conn, {
      bookingCodeGenerator: () => 'RACECODE01',
    });
    const created = await bookingModel.createBookingFromHold({
      actor: { type: 'customer', userId: CUSTOMER_ID },
      input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 80000 },
      paymentClient,
      requestId: 'req-create-race-cancel',
    });

    expect(created.bookingId).toBe(BOOKING_ID);
    expect(created.status).toBe('cancelled');
    expect(created.paymentUrl).toBeNull();
    expect(created.paymentExpiresAt).toBeNull();
    expect(bookingRow.payment_url).toBeNull();
    expect(bookingRow.payment_session_id).toBeNull();
    expect(cancelSession).toHaveBeenCalledWith({
      sessionId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      bookingId: BOOKING_ID,
      requestId: 'req-create-race-cancel',
    });
  });

  it('blocks cancelBooking (409 BOOKING_NOT_CANCELLABLE) and sets canCancel=false when pending_payment has an active payment session', async () => {
    const showtimeStartsAt = new Date(Date.now() + 5 * 60 * 60 * 1000);
    const showtimeId = '55555555-5555-4555-8555-555555555555';
    const bookingRow = {
      id: BOOKING_ID,
      showtime_id: showtimeId,
      user_id: CUSTOMER_ID,
      status: 'pending_payment',
      payment_session_id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      payment_session_status: 'pending',
      guest_email: null,
      guest_name: null,
      guest_phone: null,
    };

    const trx = vi.fn((table) => {
      if (table === 'showtimes') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn().mockResolvedValue({
            id: showtimeId,
            starts_at: showtimeStartsAt,
          }),
        };
      }
      if (table === 'bookings') {
        return {
          where: vi.fn().mockReturnThis(),
          forUpdate: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...bookingRow })),
        };
      }
      throw new Error(`Unexpected trx table: ${table}`);
    });
    trx.raw = vi.fn().mockResolvedValue({ rows: [{ now: new Date() }] });

    const conn = vi.fn((table) => {
      if (table === 'bookings') {
        return {
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({ ...bookingRow })),
        };
      }
      if (table === 'bookings as b') {
        return {
          join: vi.fn().mockReturnThis(),
          leftJoin: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          first: vi.fn(async () => ({
            bookingId: BOOKING_ID,
            bookingCode: 'K7M4Q9XT2P',
            userId: CUSTOMER_ID,
            status: bookingRow.status,
            seatSubtotal: 80000,
            comboSubtotal: 0,
            totalAmount: 80000,
            paymentSessionId: bookingRow.payment_session_id,
            paymentSessionStatus: bookingRow.payment_session_status,
            paymentUrl: 'https://payment.example.com/pay/active-session',
            paymentExpiresAt: new Date(Date.now() + 9 * 60 * 1000),
            expiresAt: new Date(Date.now() + 10 * 60 * 1000),
            cancelledAt: null,
            checkedInAt: null,
            createdAt: new Date(),
            guestName: null,
            guestEmail: null,
            guestPhone: null,
            userFullName: 'Nguyễn Văn A',
            userEmail: 'customer@example.com',
            userPhone: '0901234567',
            showtimeId,
            startsAt: showtimeStartsAt,
            endsAt: new Date(showtimeStartsAt.getTime() + 2 * 60 * 60 * 1000),
            format: '2D',
            movieId: '66666666-6666-4666-8666-666666666666',
            movieTitle: 'Phim Test',
            posterUrl: null,
            cinemaId: '77777777-7777-4777-8777-777777777777',
            cinemaName: 'CineVN Q1',
            cinemaAddress: '123 Lê Lợi',
            screenId: '88888888-8888-4888-8888-888888888888',
            screenName: 'Screen 1',
          })),
        };
      }
      if (table === 'booking_seats as bs') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockReturnThis(),
          then: (resolve) =>
            resolve([
              {
                id: '99999999-9999-4999-8999-999999999999',
                rowLabel: 'A',
                colNumber: 1,
                seatType: 'normal',
                seatPrice: 80000,
              },
            ]),
        };
      }
      if (table === 'booking_combos as bc') {
        return {
          join: vi.fn().mockReturnThis(),
          select: vi.fn().mockReturnThis(),
          where: vi.fn().mockReturnThis(),
          orderBy: vi.fn().mockResolvedValue([]),
        };
      }
      throw new Error(`Unexpected conn table: ${table}`);
    });
    conn.transaction = vi.fn(async (cb) => cb(trx));

    const bookingModel = createBookingModel(conn);

    const detail = await bookingModel.getCustomerBookingById({
      bookingId: BOOKING_ID,
      userId: CUSTOMER_ID,
    });
    expect(detail.canCancel).toBe(false);
    expect(detail.cancelPolicyReason).toContain('phiên thanh toán');

    await expect(
      bookingModel.cancelBooking({
        bookingId: BOOKING_ID,
        actor: { type: 'customer', userId: CUSTOMER_ID },
        requestId: 'req-cancel-active-session',
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'BOOKING_NOT_CANCELLABLE',
    });

    // Khi phiên đã failed (Payment Service đã chốt kết thúc) thì canCancel quay lại true.
    bookingRow.payment_session_status = 'failed';
    const detailAfterFail = await bookingModel.getCustomerBookingById({
      bookingId: BOOKING_ID,
      userId: CUSTOMER_ID,
    });
    expect(detailAfterFail.canCancel).toBe(true);
    expect(detailAfterFail.paymentUrl).toBeNull();
  });
});
import '../src/openapi/extendZod.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import {
  createAuthenticateOrGuest,
  createInMemoryIdempotencyStore,
  createOptionalCustomerActor,
  hashOpaqueToken,
} from '../src/middlewares/bookingAuth.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import { signAccessToken } from '../src/services/token.service.js';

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

function createBookingTestApp({ bookingModelOverrides = {}, paymentClientOverrides = {} } = {}) {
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
    ...bookingModelOverrides,
  };

  const paymentClient = {
    createSession: vi.fn(),
    ...paymentClientOverrides,
  };

  const validGuestHash = hashOpaqueToken('valid-guest-token');
  const expiredGuestHash = hashOpaqueToken('expired-guest-token');

  const authenticateOrGuest = createAuthenticateOrGuest({
    resolveGuestSession: async (tokenHash) => {
      if (tokenHash === validGuestHash) {
        return { id: 'gs-1', expiresAt: new Date(Date.now() + 20 * 60 * 1000) };
      }
      if (tokenHash === expiredGuestHash) {
        return { id: 'gs-2', expiresAt: new Date(Date.now() - 60 * 1000) };
      }
      return null;
    },
  });

  const optionalCustomerActor = createOptionalCustomerActor();
  const idempotencyStore = createInMemoryIdempotencyStore();

  const app = createApp({
    bookingModel,
    paymentClient,
    authenticateOrGuest,
    optionalCustomerActor,
    idempotencyStore,
  });

  return { app, bookingModel, paymentClient };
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
        ownerKey: `user:${CUSTOMER_ID}`,
      },
      bookingCode: 'K7M4Q9XT2P',
      contact: undefined,
    });
  });
});
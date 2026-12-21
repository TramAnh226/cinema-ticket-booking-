import '../src/openapi/extendZod.js';
import crypto from 'node:crypto';
import { generateKeyPairSync } from 'node:crypto';
import { importSPKI, jwtVerify } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { logger } from '../src/config/logger.js';
import { createKnexWebhookModel } from '../src/models/webhook.model.js';
import {
  createNotificationClient,
  createNotificationIdempotencyKey,
} from '../src/services/notification.client.js';
import { signPaymentWebhookPayload } from '../src/utils/webhookHmac.js';

function createInMemoryWebhookModel(initialBookings = []) {
  const bookings = new Map(initialBookings.map((b) => [b.id, { ...b }]));
  const processedEvents = new Set();
  const transitions = [];
  const failedSessions = [];
  const expiredSessions = [];

  return {
    bookings,
    processedEvents,
    transitions,
    failedSessions,
    expiredSessions,
    async withTransaction(fn) {
      return fn({});
    },
    async hasProcessedEvent(_trx, eventId) {
      return processedEvents.has(eventId);
    },
    async markEventProcessed(_trx, eventId) {
      if (processedEvents.has(eventId)) return false;
      processedEvents.add(eventId);
      return true;
    },
    async findBookingByIdForUpdate(_trx, bookingId) {
      return bookings.get(bookingId) || null;
    },
    async transitionBooking(_trx, { bookingId, to, actor, sessionId, occurredAt }) {
      const b = bookings.get(bookingId);
      if (!b) return null;
      b.status = to;
      transitions.push({ bookingId, to, actor, sessionId, occurredAt });
      return b;
    },
    async markPaymentSessionFailed(_trx, { bookingId, sessionId, occurredAt }) {
      const b = bookings.get(bookingId);
      if (!b || b.status !== BOOKING_STATUSES.PENDING_PAYMENT) return null;
      b.paymentSessionStatus = 'failed';
      b.paymentUrl = null;
      b.paymentExpiresAt = null;
      failedSessions.push({ bookingId, sessionId, occurredAt });
      return b;
    },
    async markPaymentSessionExpired(_trx, { bookingId, sessionId, occurredAt }) {
      const b = bookings.get(bookingId);
      if (!b || b.status !== BOOKING_STATUSES.PENDING_PAYMENT) return null;
      b.paymentSessionStatus = 'expired';
      b.paymentUrl = null;
      b.paymentExpiresAt = null;
      expiredSessions.push({ bookingId, sessionId, occurredAt });
      return b;
    },
    async getTicketNotificationData(_trx, bookingId) {
      const b = bookings.get(bookingId);
      if (!b) return null;
      return {
        bookingId: b.id,
        to: b.guestEmail || 'customer@example.com',
        data: {
          fullName: 'Nguyễn An',
          bookingCode: b.bookingCode,
          movieTitle: 'Mùa hè bên sông',
          cinemaName: 'CineVN Quận 1',
          screenName: 'Phòng 2',
          startsAt: '2026-12-17T13:00:00.000Z',
          seats: ['A1', 'A2'],
          combos: [{ name: 'Combo Solo', quantity: 2 }],
          totalAmount: b.totalAmount,
          qrPayload: b.bookingCode,
        },
      };
    },
  };
}

describe('@cinema/api Notification Client (Ed25519 + UUID v5 + Retry) & Payment Webhook', () => {
  it('notification client generates deterministic UUID v5 keys, signs Ed25519 token, and retries 5xx/429 up to 3 times', async () => {
    const bookingId = '0fc36fee-1956-4a16-b33d-f6fc0a150eb5';
    const k1 = createNotificationIdempotencyKey(bookingId, 'ticket-issued');
    const k2 = createNotificationIdempotencyKey(bookingId, 'ticket-issued');
    const kCancel = createNotificationIdempotencyKey(bookingId, 'booking-cancelled');

    expect(k1).toBe(k2);
    expect(k1).not.toBe(kCancel);
    expect(k1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicPem = publicKey.export({ type: 'spki', format: 'pem' });

    let calls = 0;
    const fetchMock = vi.fn(async (_url, init) => {
      calls += 1;
      const auth = init.headers.Authorization;
      expect(auth).toMatch(/^Bearer /);
      const verified = await jwtVerify(auth.slice(7), await importSPKI(publicPem, 'EdDSA'), {
        algorithms: ['EdDSA'],
        issuer: 'cinema-core-api',
        audience: 'notification-service',
      });
      expect(verified.payload.scope).toBe('mail:send');
      expect(init.headers['Idempotency-Key']).toBe(k1);

      if (calls <= 2) {
        return new Response(JSON.stringify({ error: { code: 'EMAIL_SEND_FAILED' } }), { status: 502 });
      }
      return new Response(JSON.stringify({ accepted: true, emailLogId: 'log-123' }), { status: 202 });
    });

    const client = createNotificationClient({
      baseUrl: 'http://notification.local',
      getPrivateKeyPem: () => privatePem,
      fetchImpl: fetchMock,
      retryDelaysMs: [0, 0, 0],
    });

    const res = await client.sendTicketIssued({
      bookingId,
      to: 'an@example.com',
      data: {
        fullName: 'Nguyễn An',
        bookingCode: 'K7M4Q9XT2P',
        movieTitle: 'Phim A',
        cinemaName: 'Rạp 1',
        screenName: 'Phòng 1',
        startsAt: '2026-12-17T13:00:00Z',
        seats: ['A1'],
        combos: [],
        totalAmount: 75000,
        qrPayload: 'K7M4Q9XT2P',
      },
      requestId: 'req-123',
    });

    expect(calls).toBe(3);
    expect(res).toEqual({ sent: true, accepted: true, emailLogId: 'log-123' });

    // 422 should NOT retry
    let badCalls = 0;
    const clientNoRetry = createNotificationClient({
      baseUrl: 'http://notification.local',
      getPrivateKeyPem: () => privatePem,
      fetchImpl: async () => {
        badCalls += 1;
        return new Response(JSON.stringify({ error: { code: 'VALIDATION_ERROR' } }), { status: 422 });
      },
      retryDelaysMs: [0, 0, 0],
    });
    const badRes = await clientNoRetry.sendBookingCancelled({
      bookingId,
      to: 'an@example.com',
      data: { bookingCode: 'K7M4Q9XT2P' },
    });
    expect(badCalls).toBe(1);
    expect(badRes.sent).toBe(false);

    // Invalid PEM signing error is caught inside retry/try-catch and returns { sent: false }
    const brokenClient = createNotificationClient({
      baseUrl: 'http://notification.local',
      getPrivateKeyPem: () => 'INVALID_PEM_KEY',
      fetchImpl: vi.fn(),
      retryDelaysMs: [0],
    });
    const brokenRes = await brokenClient.sendVerificationEmail({
      to: 'an@example.com',
      fullName: 'Nguyễn An',
      verifyUrl: 'https://cinevn.example/verify?t=1',
    });
    expect(brokenRes).toEqual({ sent: false });
  });

  it('POST /api/v1/webhooks/payment verifies HMAC/timestamp, handles idempotency, transitions, late payments, and notification failures safely', async () => {
    const bookingId1 = '0fc36fee-1956-4a16-b33d-f6fc0a150eb5';
    const bookingIdExpired = '1fc36fee-1956-4a16-b33d-f6fc0a150eb6';
    const bookingIdExpireTarget = '2fc36fee-1956-4a16-b33d-f6fc0a150eb7';
    const bookingIdCancelled = '3fc36fee-1956-4a16-b33d-f6fc0a150eb8';
    const bookingIdCheckedIn = '4fc36fee-1956-4a16-b33d-f6fc0a150eb9';
    const bookingIdUsd = '5fc36fee-1956-4a16-b33d-f6fc0a150eb0';

    const webhookModel = createInMemoryWebhookModel([
      {
        id: bookingId1,
        bookingCode: 'K7M4Q9XT2P',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        totalAmount: 280000,
        currency: 'VND',
        paymentSessionId: 'ps_1',
        guestEmail: 'an@example.com',
      },
      {
        id: bookingIdExpired,
        bookingCode: 'EXP1234567',
        status: BOOKING_STATUSES.EXPIRED,
        totalAmount: 150000,
        currency: 'VND',
        paymentSessionId: 'ps_late',
      },
      {
        id: bookingIdExpireTarget,
        bookingCode: 'EXP9999999',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        totalAmount: 100000,
        currency: 'VND',
        paymentSessionId: 'ps_exp',
      },
      {
        id: bookingIdCancelled,
        bookingCode: 'CAN1234567',
        status: BOOKING_STATUSES.CANCELLED,
        totalAmount: 120000,
        currency: 'VND',
        paymentSessionId: 'ps_can',
      },
      {
        id: bookingIdCheckedIn,
        bookingCode: 'CHK1234567',
        status: BOOKING_STATUSES.CHECKED_IN,
        totalAmount: 95000,
        currency: 'VND',
        paymentSessionId: 'ps_chk',
      },
      {
        id: bookingIdUsd,
        bookingCode: 'CUR1234567',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        totalAmount: 150000,
        currency: 'USD',
        paymentSessionId: 'ps_cur',
      },
    ]);

    const ticketCalls = [];
    const notificationClient = {
      async sendTicketIssued(payload) {
        ticketCalls.push(payload);
        throw new Error('Notification down should not fail webhook');
      },
    };

    const app = createApp({
      webhookModel,
      notificationClient,
      getWebhookSecret: () => env.PAYMENT_WEBHOOK_SECRET,
    });

    const sendSigned = (payloadObj, { eventIdOverride, timestampOverride, sigOverride, rawOverride } = {}) => {
      const rawBody = rawOverride ?? JSON.stringify(payloadObj);
      const eventId = eventIdOverride ?? payloadObj?.eventId ?? 'evt_default';
      const timestamp = timestampOverride ?? String(Date.now());
      const signature =
        sigOverride ??
        signPaymentWebhookPayload({
          eventId,
          timestamp,
          rawBody,
          secret: env.PAYMENT_WEBHOOK_SECRET,
        });

      return request(app)
        .post('/api/v1/webhooks/payment')
        .set('Content-Type', 'application/json')
        .set('X-Event-Id', eventId)
        .set('X-Timestamp', timestamp)
        .set('X-Signature', signature)
        .send(rawBody);
    };

    // Missing headers -> 401
    const missingHdr = await request(app).post('/api/v1/webhooks/payment').send('{}');
    expect(missingHdr.status).toBe(401);

    // Expired timestamp (> 5m) -> 401
    const oldTs = String(Date.now() - 6 * 60 * 1000);
    const expiredTsRes = await sendSigned(
      {
        eventId: 'evt_old',
        type: 'payment.succeeded',
        sessionId: 'ps_1',
        bookingRef: bookingId1,
        amount: 280000,
        currency: 'VND',
        occurredAt: '2026-12-17T12:05:00Z',
      },
      { timestampOverride: oldTs },
    );
    expect(expiredTsRes.status).toBe(401);

    // Tampered signature -> 401
    const badSigRes = await sendSigned(
      {
        eventId: 'evt_bad_sig',
        type: 'payment.succeeded',
        sessionId: 'ps_1',
        bookingRef: bookingId1,
        amount: 280000,
        occurredAt: '2026-12-17T12:05:00Z',
      },
      { sigOverride: '0'.repeat(64) },
    );
    expect(badSigRes.status).toBe(401);

    // Wrong amount -> 422 (and NOT marked processed)
    const badAmountRes = await sendSigned({
      eventId: 'evt_bad_amt',
      type: 'payment.succeeded',
      sessionId: 'ps_1',
      bookingRef: bookingId1,
      amount: 999999,
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(badAmountRes.status).toBe(422);
    expect(webhookModel.processedEvents.has('evt_bad_amt')).toBe(false);

    // Body eventId differs from X-Event-Id -> 422
    const mismatchEventRes = await sendSigned(
      {
        eventId: 'evt_body_different',
        type: 'payment.succeeded',
        sessionId: 'ps_1',
        bookingRef: bookingId1,
        amount: 280000,
        occurredAt: '2026-12-17T12:05:00Z',
      },
      { eventIdOverride: 'evt_header_only' },
    );
    expect(mismatchEventRes.status).toBe(422);
    expect(mismatchEventRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(webhookModel.processedEvents.has('evt_body_different')).toBe(false);

    // Non-VND currency -> 422 schema validation
    const invalidCurrencyRes = await sendSigned({
      eventId: 'evt_bad_cur_schema',
      type: 'payment.succeeded',
      sessionId: 'ps_1',
      bookingRef: bookingId1,
      amount: 280000,
      currency: 'USD',
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(invalidCurrencyRes.status).toBe(422);
    expect(webhookModel.processedEvents.has('evt_bad_cur_schema')).toBe(false);

    // Booking currency differs from payload currency -> 422 CURRENCY_MISMATCH
    const mismatchCurrencyRes = await sendSigned({
      eventId: 'evt_cur_mismatch',
      type: 'payment.succeeded',
      sessionId: 'ps_cur',
      bookingRef: bookingIdUsd,
      amount: 150000,
      currency: 'VND',
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(mismatchCurrencyRes.status).toBe(422);
    expect(mismatchCurrencyRes.body.error.code).toBe('CURRENCY_MISMATCH');
    expect(webhookModel.processedEvents.has('evt_cur_mismatch')).toBe(false);

    // Session ID mismatch -> logs LATE_PAYMENT when payment.succeeded arrives late for an older session, then returns 422 SESSION_MISMATCH
    const pendingLateWarnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    try {
      const mismatchSessionRes = await sendSigned({
        eventId: 'evt_bad_session',
        type: 'payment.succeeded',
        sessionId: 'ps_wrong_session',
        bookingRef: bookingId1,
        amount: 280000,
        currency: 'VND',
        occurredAt: '2026-12-17T12:05:00Z',
      });
      expect(mismatchSessionRes.status).toBe(422);
      expect(mismatchSessionRes.body.error.code).toBe('SESSION_MISMATCH');
      expect(webhookModel.processedEvents.has('evt_bad_session')).toBe(false);

      const stalePendingLogs = pendingLateWarnSpy.mock.calls.filter(
        ([meta]) => meta?.code === 'LATE_PAYMENT',
      );
      expect(stalePendingLogs).toHaveLength(1);
      expect(stalePendingLogs[0][0]).toMatchObject({
        code: 'LATE_PAYMENT',
        reason: 'STALE_PAYMENT_SESSION',
        eventId: 'evt_bad_session',
        bookingId: bookingId1,
        sessionId: 'ps_wrong_session',
        expectedSessionId: 'ps_1',
        amount: 280000,
        bookingStatus: BOOKING_STATUSES.PENDING_PAYMENT,
      });

      const mismatchExpiredSessionRes = await sendSigned({
        eventId: 'evt_bad_session_expired',
        type: 'payment.expired',
        sessionId: 'ps_wrong_session',
        bookingRef: bookingId1,
        amount: 280000,
        currency: 'VND',
        occurredAt: '2026-12-17T12:05:30Z',
      });
      expect(mismatchExpiredSessionRes.status).toBe(422);
      expect(mismatchExpiredSessionRes.body.error.code).toBe('SESSION_MISMATCH');
      expect(
        pendingLateWarnSpy.mock.calls.filter(([meta]) => meta?.code === 'LATE_PAYMENT'),
      ).toHaveLength(1);
    } finally {
      pendingLateWarnSpy.mockRestore();
    }

    // Unknown booking -> 404
    const notFoundRes = await sendSigned({
      eventId: 'evt_404',
      type: 'payment.succeeded',
      sessionId: 'ps_1',
      bookingRef: crypto.randomUUID(),
      amount: 280000,
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(notFoundRes.status).toBe(404);

    // payment.failed -> keeps pending_payment and marks payment session failed
    const failedRes = await sendSigned({
      eventId: 'evt_fail_1',
      type: 'payment.failed',
      sessionId: 'ps_1',
      bookingRef: bookingId1,
      amount: 280000,
      occurredAt: '2026-12-17T12:04:00Z',
    });
    expect(failedRes.status).toBe(200);
    expect(failedRes.body).toEqual({ received: true, duplicate: false });
    expect(webhookModel.bookings.get(bookingId1).status).toBe(BOOKING_STATUSES.PENDING_PAYMENT);
    expect(webhookModel.bookings.get(bookingId1).paymentSessionStatus).toBe('failed');
    expect(webhookModel.failedSessions).toHaveLength(1);
    expect(webhookModel.failedSessions[0]).toMatchObject({
      bookingId: bookingId1,
      sessionId: 'ps_1',
    });

    // payment.succeeded -> confirmed + notification even if notification throws!
    const okRes = await sendSigned({
      eventId: 'evt_ok_1',
      type: 'payment.succeeded',
      sessionId: 'ps_1',
      bookingRef: bookingId1,
      amount: 280000,
      currency: 'VND',
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(okRes.status).toBe(200);
    expect(okRes.body).toEqual({ received: true, duplicate: false });
    expect(webhookModel.bookings.get(bookingId1).status).toBe(BOOKING_STATUSES.CONFIRMED);
    expect(ticketCalls).toHaveLength(1);

    // Duplicate eventId -> 200 duplicate: true, no second transition or email
    const dupRes = await sendSigned({
      eventId: 'evt_ok_1',
      type: 'payment.succeeded',
      sessionId: 'ps_1',
      bookingRef: bookingId1,
      amount: 280000,
      currency: 'VND',
      occurredAt: '2026-12-17T12:05:00Z',
    });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body).toEqual({ received: true, duplicate: true });
    expect(ticketCalls).toHaveLength(1);

    // Late payment on expired and cancelled bookings -> does NOT restore, logs LATE_PAYMENT, returns 200
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    try {
      const lateRes = await sendSigned({
        eventId: 'evt_late_1',
        type: 'payment.succeeded',
        sessionId: 'ps_late',
        bookingRef: bookingIdExpired,
        amount: 150000,
        occurredAt: '2026-12-17T12:20:00Z',
      });
      expect(lateRes.status).toBe(200);
      expect(webhookModel.bookings.get(bookingIdExpired).status).toBe(BOOKING_STATUSES.EXPIRED);

      const lateCancelledRes = await sendSigned({
        eventId: 'evt_late_cancelled',
        type: 'payment.succeeded',
        sessionId: 'ps_can',
        bookingRef: bookingIdCancelled,
        amount: 120000,
        occurredAt: '2026-12-17T12:22:00Z',
      });
      expect(lateCancelledRes.status).toBe(200);
      expect(webhookModel.bookings.get(bookingIdCancelled).status).toBe(BOOKING_STATUSES.CANCELLED);

      // Late payment from an OLD session (ps_old) when booking has ps_new and is expired/cancelled must still log LATE_PAYMENT (200) instead of 422
      const lateOldSessionExpiredRes = await sendSigned({
        eventId: 'evt_late_old_session_exp',
        type: 'payment.succeeded',
        sessionId: 'ps_old_session',
        bookingRef: bookingIdExpired,
        amount: 150000,
        occurredAt: '2026-12-17T12:22:30Z',
      });
      expect(lateOldSessionExpiredRes.status).toBe(200);

      const lateOldSessionConfirmedRes = await sendSigned({
        eventId: 'evt_late_old_session_confirmed',
        type: 'payment.succeeded',
        sessionId: 'ps_old_session_dup',
        bookingRef: bookingId1,
        amount: 280000,
        occurredAt: '2026-12-17T12:22:45Z',
      });
      expect(lateOldSessionConfirmedRes.status).toBe(200);

      const lateLogs = warnSpy.mock.calls.filter(([meta]) => meta?.code === 'LATE_PAYMENT');
      expect(lateLogs).toHaveLength(4);
      expect(lateLogs[0][0]).toMatchObject({
        code: 'LATE_PAYMENT',
        bookingId: bookingIdExpired,
        sessionId: 'ps_late',
        amount: 150000,
        eventId: 'evt_late_1',
      });
      expect(lateLogs[1][0]).toMatchObject({
        code: 'LATE_PAYMENT',
        bookingId: bookingIdCancelled,
        sessionId: 'ps_can',
        amount: 120000,
        eventId: 'evt_late_cancelled',
      });
      expect(lateLogs[2][0]).toMatchObject({
        code: 'LATE_PAYMENT',
        bookingId: bookingIdExpired,
        sessionId: 'ps_old_session',
        expectedSessionId: 'ps_late',
      });
      expect(lateLogs[3][0]).toMatchObject({
        code: 'LATE_PAYMENT',
        reason: 'ALREADY_CONFIRMED_OTHER_SESSION',
        bookingId: bookingId1,
        sessionId: 'ps_old_session_dup',
        expectedSessionId: 'ps_1',
      });
    } finally {
      warnSpy.mockRestore();
    }

    // payment.succeeded on already checked_in booking -> returns 200 without modifying or emailing
    const checkedInRes = await sendSigned({
      eventId: 'evt_checked_in',
      type: 'payment.succeeded',
      sessionId: 'ps_chk',
      bookingRef: bookingIdCheckedIn,
      amount: 95000,
      occurredAt: '2026-12-17T12:23:00Z',
    });
    expect(checkedInRes.status).toBe(200);
    expect(checkedInRes.body).toEqual({ received: true, duplicate: false });
    expect(webhookModel.bookings.get(bookingIdCheckedIn).status).toBe(BOOKING_STATUSES.CHECKED_IN);
    expect(ticketCalls).toHaveLength(1);

    // payment.expired -> marks payment session expired while keeping pending_payment (booking expiry job handles grace period)
    const expRes = await sendSigned({
      eventId: 'evt_exp_1',
      type: 'payment.expired',
      sessionId: 'ps_exp',
      bookingRef: bookingIdExpireTarget,
      amount: 100000,
      occurredAt: '2026-12-17T12:25:00Z',
    });
    expect(expRes.status).toBe(200);
    expect(expRes.body).toEqual({ received: true, duplicate: false });
    expect(webhookModel.bookings.get(bookingIdExpireTarget).status).toBe(
      BOOKING_STATUSES.PENDING_PAYMENT,
    );
    expect(webhookModel.bookings.get(bookingIdExpireTarget).paymentSessionStatus).toBe('expired');
    expect(webhookModel.bookings.get(bookingIdExpireTarget).paymentUrl).toBeNull();
    expect(webhookModel.expiredSessions).toHaveLength(1);
    expect(webhookModel.expiredSessions[0]).toMatchObject({
      bookingId: bookingIdExpireTarget,
      sessionId: 'ps_exp',
    });
  });

  it('returns 200 immediately after DB commit without waiting for slow Notification retries', async () => {
    const bookingId = '3fc36fee-1956-4a16-b33d-f6fc0a150eb8';
    const webhookModel = createInMemoryWebhookModel([
      {
        id: bookingId,
        bookingCode: 'ASYNC12345',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        totalAmount: 150000,
        currency: 'VND',
        paymentSessionId: 'ps_async',
        guestEmail: 'async@example.com',
      },
    ]);

    let resolveSlowEmail;
    let notifyDispatched = false;
    const notificationClient = {
      sendTicketIssued: vi.fn(
        () =>
          new Promise((resolve) => {
            notifyDispatched = true;
            resolveSlowEmail = resolve;
          }),
      ),
    };

    const app = createApp({
      webhookModel,
      notificationClient,
      getWebhookSecret: () => env.PAYMENT_WEBHOOK_SECRET,
    });

    const payload = {
      eventId: 'evt_async_1',
      type: 'payment.succeeded',
      sessionId: 'ps_async',
      bookingRef: bookingId,
      amount: 150000,
      currency: 'VND',
      occurredAt: '2026-12-17T12:05:00Z',
    };
    const rawBody = JSON.stringify(payload);
    const timestamp = String(Date.now());
    const signature = signPaymentWebhookPayload({
      eventId: payload.eventId,
      timestamp,
      rawBody,
      secret: env.PAYMENT_WEBHOOK_SECRET,
    });

    const res = await request(app)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('X-Event-Id', payload.eventId)
      .set('X-Timestamp', timestamp)
      .set('X-Signature', signature)
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ received: true, duplicate: false });
    expect(notifyDispatched).toBe(true);
    expect(webhookModel.bookings.get(bookingId).status).toBe(BOOKING_STATUSES.CONFIRMED);
    resolveSlowEmail({ sent: true });
  });

  it('createKnexWebhookModel delegates transitionBooking and markPaymentSessionFailed to shared booking helpers', async () => {
    const updatedBooking = {
      id: 'booking-1',
      status: BOOKING_STATUSES.CONFIRMED,
      payment_session_id: null,
    };
    const applyBookingTransition = vi.fn().mockResolvedValue(updatedBooking);
    const markBookingPaymentSessionFailed = vi.fn().mockResolvedValue({
      id: 'booking-1',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      payment_session_status: 'failed',
    });

    const updateCalls = [];
    const trx = vi.fn((table) => {
      expect(table).toBe('bookings');
      const query = {
        where: vi.fn((arg) => {
          if (typeof arg === 'function') {
            const sub = { where: vi.fn().mockReturnThis(), orWhereNull: vi.fn().mockReturnThis() };
            arg(sub);
          }
          return query;
        }),
        update: vi.fn((fields) => {
          updateCalls.push(fields);
          return query;
        }),
        returning: vi.fn(() => Promise.resolve([{ id: 'booking-1', payment_session_status: 'expired' }])),
      };
      return query;
    });
    trx.schema = {
      hasColumn: vi.fn().mockResolvedValue(true),
    };

    const model = createKnexWebhookModel(
      {},
      { applyBookingTransition, markBookingPaymentSessionFailed },
    );

    const occurredAt = '2026-12-17T12:05:00.000Z';
    const transitioned = await model.transitionBooking(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CONFIRMED,
      actor: 'webhook',
      sessionId: 'ps_123',
      occurredAt,
    });

    expect(transitioned).toEqual(updatedBooking);
    expect(applyBookingTransition).toHaveBeenCalledWith(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CONFIRMED,
      actor: 'webhook',
      now: new Date(occurredAt),
    });
    expect(updateCalls[0]).toMatchObject({
      payment_session_status: 'succeeded',
      payment_session_id: 'ps_123',
    });

    await model.markPaymentSessionFailed(trx, {
      bookingId: 'booking-1',
      sessionId: 'ps_123',
      occurredAt,
    });

    expect(markBookingPaymentSessionFailed).toHaveBeenCalledWith(trx, {
      bookingId: 'booking-1',
      sessionId: 'ps_123',
      now: new Date(occurredAt),
    });

    await model.markPaymentSessionExpired(trx, {
      bookingId: 'booking-1',
      sessionId: 'ps_123',
      occurredAt,
    });

    expect(updateCalls[1]).toEqual({
      payment_session_status: 'expired',
      payment_url: null,
      payment_expires_at: null,
      updated_at: new Date(occurredAt),
    });
  });
});

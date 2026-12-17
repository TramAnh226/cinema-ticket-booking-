import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPaymentApp } from '../src/app.js';
import { env, loadEnv } from '../src/config/env.js';
import { isAllowedReturnUrl } from '../src/services/payment.service.js';
import { signWebhookPayload, verifyWebhookSignature } from '../src/utils/hmac.js';

function createInMemoryPaymentModel() {
  const transactions = new Map();
  const byIdempotency = new Map();
  const deliveries = [];

  return {
    deliveries,
    async findBySessionId(sessionId) {
      return transactions.get(sessionId) ?? null;
    },
    async findByIdempotencyKey(key) {
      return byIdempotency.get(key) ?? null;
    },
    async createTransaction(data) {
      const row = {
        id: crypto.randomUUID(),
        session_id: data.sessionId,
        booking_ref: data.bookingRef,
        amount: data.amount,
        currency: data.currency ?? 'VND',
        description: data.description ?? null,
        status: data.status ?? 'pending',
        idempotency_key: data.idempotencyKey ?? null,
        return_url: data.returnUrl ?? null,
        expires_at: data.expiresAt,
        paid_at: null,
      };
      transactions.set(row.session_id, row);
      if (row.idempotency_key) {
        byIdempotency.set(row.idempotency_key, row);
      }
      return row;
    },
    async updateTransactionStatus(sessionId, { status, paidAt = null }) {
      const existing = transactions.get(sessionId);
      if (!existing || existing.status !== 'pending') return null;
      const updated = { ...existing, status, paid_at: paidAt };
      transactions.set(sessionId, updated);
      if (updated.idempotency_key) {
        byIdempotency.set(updated.idempotency_key, updated);
      }
      return updated;
    },
    async createWebhookDelivery(data) {
      const row = {
        id: crypto.randomUUID(),
        transaction_id: data.transactionId,
        event_id: data.eventId,
        event_type: data.eventType,
        target_url: data.targetUrl,
        request_id: data.requestId,
        payload: data.payload,
        signature: data.signature,
        delivery_status: data.deliveryStatus,
        attempts: data.attempts,
        next_attempt_at: data.nextAttemptAt,
        created_at: new Date(),
        updated_at: new Date(),
      };
      deliveries.push(row);
      return row;
    },
    async updateWebhookDelivery(id, data) {
      const idx = deliveries.findIndex((d) => d.id === id);
      if (idx === -1) return null;
      const updated = { ...deliveries[idx], updated_at: new Date() };
      if (data.deliveryStatus !== undefined) updated.delivery_status = data.deliveryStatus;
      if (data.httpStatus !== undefined) updated.http_status = data.httpStatus;
      if (data.attempts !== undefined) updated.attempts = data.attempts;
      if (data.lastError !== undefined) updated.last_error = data.lastError;
      if (data.signature !== undefined) updated.signature = data.signature;
      if (data.nextAttemptAt !== undefined) updated.next_attempt_at = data.nextAttemptAt;
      if (data.deliveredAt !== undefined) updated.delivered_at = data.deliveredAt;
      deliveries[idx] = updated;
      return deliveries[idx];
    },
    async claimDueWebhookDeliveries({ staleAfterMs = 60_000 } = {}) {
      const now = Date.now();
      return deliveries
        .filter((delivery) => {
          if (delivery.delivery_status === 'pending') {
            return !delivery.next_attempt_at || new Date(delivery.next_attempt_at).getTime() <= now;
          }
          return (
            delivery.delivery_status === 'sending' &&
            delivery.updated_at.getTime() <= now - staleAfterMs
          );
        })
        .map((delivery) => {
          delivery.delivery_status = 'sending';
          delivery.attempts += 1;
          delivery.updated_at = new Date();
          return delivery;
        });
    },
  };
}

describe('@cinema/payment API, mock checkout & HMAC', () => {
  const secret = 'test_webhook_secret_32_characters_minimum';
  let paymentModel;
  let webhookCalls;
  let fetchResponse;
  let app;

  beforeEach(() => {
    paymentModel = createInMemoryPaymentModel();
    webhookCalls = [];
    fetchResponse = async () => ({ ok: true, status: 200 });
    const fetchImpl = async (url, options) => {
      webhookCalls.push({ url, options });
      return fetchResponse(url, options);
    };
    app = createPaymentApp({ paymentModel, fetchImpl, retryDelaysMs: [0, 0, 0, 0] });
  });

  it('GET /health returns 200', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('@cinema/payment');
  });

  it('rejects missing or wrong API key with 401', async () => {
    const res1 = await request(app).post('/api/v1/payments/sessions').send({});
    expect(res1.status).toBe(401);

    const res2 = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', 'wrong-key')
      .send({});
    expect(res2.status).toBe(401);
  });

  it('rejects invalid payload or disallowed returnUrl with 422', async () => {
    const resInvalid = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({ bookingRef: '', amount: -10 });
    expect(resInvalid.status).toBe(422);
    expect(resInvalid.body.error.details?.fieldErrors).toBeTruthy();
    expect(resInvalid.body.error.requestId).toBeTruthy();

    const resOpenRedirect = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({
        bookingRef: 'BK123456',
        amount: 190000,
        returnUrl: 'https://evil.example.com/phish',
      });
    expect(resOpenRedirect.status).toBe(422);
    expect(resOpenRedirect.body.error.code).toBe('INVALID_RETURN_URL');
  });

  it('accepts valid API key and supports idempotencyKey', async () => {
    const res1 = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .set('idempotency-key', 'idem-booking-1')
      .send({
        bookingRef: 'BK123456',
        amount: 190000,
        returnUrl: `${env.CLIENT_ORIGIN}/checkout/result?bookingCode=BK123456`,
      });
    expect(res1.status).toBe(201);
    expect(res1.body.bookingRef).toBe('BK123456');
    expect(res1.body.status).toBe('pending');
    expect(res1.body.paymentUrl).toContain(`/pay/${res1.body.sessionId}`);
    expect(res1.headers.location).toBe(res1.body.paymentUrl);

    const res2 = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .set('idempotency-key', 'idem-booking-1')
      .send({
        bookingRef: 'BK123456',
        amount: 190000,
        returnUrl: `${env.CLIENT_ORIGIN}/checkout/result?bookingCode=BK123456`,
      });
    expect(res2.status).toBe(200);
    expect(res2.body.sessionId).toBe(res1.body.sessionId);

    const mismatch = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .set('idempotency-key', 'idem-booking-1')
      .send({
        bookingRef: 'BK123456',
        amount: 190001,
        returnUrl: `${env.CLIENT_ORIGIN}/checkout/result?bookingCode=BK123456`,
      });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('renders escaped HTML mock checkout page and returns 404 for unknown session', async () => {
    const notFoundRes = await request(app).get(`/pay/${crypto.randomUUID()}`);
    expect(notFoundRes.status).toBe(404);

    const createRes = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({
        bookingRef: 'BK999',
        amount: 95000,
        description: '<script>alert(1)</script>',
      });

    const pageRes = await request(app).get(`/pay/${createRes.body.sessionId}`);
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers['content-security-policy']).toContain('form-action');
    expect(pageRes.headers['content-security-policy']).toContain(
      new URL(env.CLIENT_ORIGIN).origin,
    );
    expect(pageRes.text).toContain('BK999');
    expect(pageRes.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(pageRes.text).not.toContain('<script>alert(1)</script>');
  });

  it('simulates paid outcome, sends signed HMAC webhook, and redirects 302', async () => {
    const returnUrl = `${env.CLIENT_ORIGIN}/checkout/result?bookingCode=BK777`;
    const createRes = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({ bookingRef: 'BK777', amount: 150000, returnUrl });

    const simRes = await request(app)
      .post(`/pay/${createRes.body.sessionId}/simulate`)
      .type('form')
      .send({ outcome: 'paid' });

    expect(simRes.status).toBe(302);
    expect(simRes.headers.location).toBe(returnUrl);
    expect(webhookCalls).toHaveLength(1);

    const call = webhookCalls[0];
    const headers = call.options.headers;
    const rawBody = call.options.body;
    const parsed = JSON.parse(rawBody);

    expect(parsed.type).toBe('payment.succeeded');
    expect(parsed.status).toBe('paid');
    expect(parsed.bookingRef).toBe('BK777');
    expect(
      verifyWebhookSignature({
        eventId: headers['X-Event-Id'],
        timestamp: headers['X-Timestamp'],
        payload: rawBody,
        signature: headers['X-Signature'],
        secret: env.PAYMENT_WEBHOOK_SECRET,
      }),
    ).toEqual({ valid: true });

    // Re-submitting finalized session is idempotent (no duplicate webhook)
    const repeatRes = await request(app)
      .post(`/pay/${createRes.body.sessionId}/simulate`)
      .type('form')
      .send({ outcome: 'failed' });
    expect(repeatRes.status).toBe(302);
    expect(webhookCalls).toHaveLength(1);
  });

  it('retries failed webhooks with the same event id and a valid signature', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({ bookingRef: 'BK-RETRY', amount: 120000 });

    fetchResponse = async () =>
      webhookCalls.length === 1 ? { ok: false, status: 503 } : { ok: true, status: 200 };

    await request(app)
      .post(`/pay/${createRes.body.sessionId}/simulate`)
      .type('form')
      .send({ outcome: 'paid' });

    expect(paymentModel.deliveries[0].delivery_status).toBe('pending');
    expect(paymentModel.deliveries[0].attempts).toBe(1);

    await app.locals.paymentService.retryPendingWebhooks();

    expect(webhookCalls).toHaveLength(2);
    const [first, retry] = webhookCalls;
    expect(retry.options.headers['X-Event-Id']).toBe(
      first.options.headers['X-Event-Id'],
    );
    expect(
      verifyWebhookSignature({
        eventId: retry.options.headers['X-Event-Id'],
        timestamp: retry.options.headers['X-Timestamp'],
        payload: retry.options.body,
        signature: retry.options.headers['X-Signature'],
        secret: env.PAYMENT_WEBHOOK_SECRET,
      }),
    ).toEqual({ valid: true });
    expect(paymentModel.deliveries[0].delivery_status).toBe('delivered');
    expect(paymentModel.deliveries[0].attempts).toBe(2);
  });

  it('notifies Core when opening an expired session', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({
        bookingRef: 'BK-EXPIRED',
        amount: 120000,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      });

    const page = await request(app).get(`/pay/${createRes.body.sessionId}`);

    expect(page.status).toBe(200);
    expect(page.text).toContain('Phiên đã hết hạn');
    expect(webhookCalls).toHaveLength(1);
    expect(JSON.parse(webhookCalls[0].options.body)).toMatchObject({
      type: 'payment.expired',
      status: 'expired',
      bookingRef: 'BK-EXPIRED',
    });
  });

  it('sends only one webhook when two /simulate requests race concurrently', async () => {
    const createRes = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({ bookingRef: 'BK-RACE', amount: 120000 });

    const [resA, resB] = await Promise.all([
      request(app)
        .post(`/pay/${createRes.body.sessionId}/simulate`)
        .type('form')
        .send({ outcome: 'paid' }),
      request(app)
        .post(`/pay/${createRes.body.sessionId}/simulate`)
        .type('form')
        .send({ outcome: 'paid' }),
    ]);

    expect(resA.status).toBe(302);
    expect(resB.status).toBe(302);
    expect(webhookCalls).toHaveLength(1);
  });

  it('rejects invalid outcome with 400 and unknown session with 404 on simulate', async () => {
    const badOutcome = await request(app)
      .post(`/pay/${crypto.randomUUID()}/simulate`)
      .type('form')
      .send({ outcome: 'hacked' });
    expect(badOutcome.status).toBe(400);

    const missingSession = await request(app)
      .post(`/pay/${crypto.randomUUID()}/simulate`)
      .type('form')
      .send({ outcome: 'failed' });
    expect(missingSession.status).toBe(404);
  });

  describe('HMAC & URL unit tests (>= 8 cases)', () => {
    const now = 1_700_000_000_000;
    const payload = { bookingRef: 'BK123', status: 'paid' };
    const sig = signWebhookPayload({ eventId: 'evt-1', timestamp: now, payload, secret });

    it('accepts valid signature within 5 minutes', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: now,
          payload,
          signature: sig,
          secret,
          nowMs: now + 60_000,
        }),
      ).toEqual({ valid: true });
    });

    it('rejects expired timestamp older than 5 minutes', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: now,
          payload,
          signature: sig,
          secret,
          nowMs: now + 6 * 60_000,
        }),
      ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
    });

    it('rejects timestamp more than 5 minutes in the future', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: now + 6 * 60_000,
          payload,
          signature: sig,
          secret,
          nowMs: now,
        }),
      ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
    });

    it('rejects non-numeric timestamp', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: 'not-a-number',
          payload,
          signature: sig,
          secret,
          nowMs: now,
        }),
      ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
    });

    it('rejects missing required fields', () => {
      expect(
        verifyWebhookSignature({
          eventId: '',
          timestamp: now,
          payload,
          signature: sig,
          secret,
        }),
      ).toEqual({ valid: false, reason: 'MISSING_FIELDS' });
    });

    it('rejects tampered payload', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: now,
          payload: { bookingRef: 'BK123', status: 'tampered' },
          signature: sig,
          secret,
          nowMs: now + 1000,
        }),
      ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });
    });

    it('rejects tampered eventId or wrong signature length', () => {
      expect(
        verifyWebhookSignature({
          eventId: 'evt-2',
          timestamp: now,
          payload,
          signature: sig,
          secret,
          nowMs: now + 1000,
        }),
      ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });

      expect(
        verifyWebhookSignature({
          eventId: 'evt-1',
          timestamp: now,
          payload,
          signature: 'short',
          secret,
          nowMs: now + 1000,
        }),
      ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });
    });

    it('validates allowed returnUrl origins against CLIENT_ORIGIN', () => {
      expect(isAllowedReturnUrl('http://localhost:5173/checkout', 'http://localhost:5173')).toBe(
        true,
      );
      expect(isAllowedReturnUrl('https://evil.com/steal', 'http://localhost:5173')).toBe(false);
      expect(isAllowedReturnUrl('javascript:alert(1)', 'http://localhost:5173')).toBe(false);
    });
  });

  it('requires real DB URL & secrets in production while preserving dev/test defaults', () => {
    expect(loadEnv({ NODE_ENV: 'test' }).PAYMENT_API_KEY).toContain('dev_payment_api_key');

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          PAYMENT_DATABASE_URL: 'postgresql://prod_pay:strong@db:5432/cinema_payment',
          PAYMENT_API_KEY: 'dev_payment_api_key_at_least_32_chars_long_abcdef',
          PAYMENT_WEBHOOK_SECRET: 'prod_webhook_hmac_secret_at_least_32_chars_long_98765',
        }),
      ).toThrow(/Insecure production environment/);
    } finally {
      errSpy.mockRestore();
    }

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      PAYMENT_DATABASE_URL: 'postgresql://prod_pay:strong@db:5432/cinema_payment',
      PAYMENT_API_KEY: 'prod_payment_api_key_at_least_32_chars_long_98765',
      PAYMENT_WEBHOOK_SECRET: 'prod_webhook_hmac_secret_at_least_32_chars_long_98765',
    });
    expect(prodEnv.NODE_ENV).toBe('production');
  });
});

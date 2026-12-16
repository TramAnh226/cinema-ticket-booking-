import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createPaymentApp } from '../src/app.js';
import { env, loadEnv } from '../src/config/env.js';
import { signWebhookPayload, verifyWebhookSignature } from '../src/utils/hmac.js';

describe('@cinema/payment security & HMAC', () => {
  const app = createPaymentApp();
  const secret = 'test_webhook_secret_32_characters_minimum';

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

  it('accepts valid API key', async () => {
    const res = await request(app)
      .post('/api/v1/payments/sessions')
      .set('x-api-key', env.PAYMENT_API_KEY)
      .send({ bookingRef: 'BK123456' });
    expect(res.status).toBe(201);
    expect(res.body.bookingRef).toBe('BK123456');
  });

  it('verifies valid HMAC signature within 5 minutes and rejects invalid/expired ones', () => {
    const now = 1_700_000_000_000;
    const payload = { bookingRef: 'BK123', status: 'paid' };
    const sig = signWebhookPayload({
      eventId: 'evt-1',
      timestamp: now,
      payload,
      secret,
    });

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

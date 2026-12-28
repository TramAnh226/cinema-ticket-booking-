import express from 'express';
import { generateKeyPairSync } from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { POSTER_CLOUD_NAME } from '@cinema/shared/constants';

import { createApp } from '../src/app.js';
import {
  createShareController,
  resolveSharePosterUrl,
} from '../src/controllers/share.controller.js';
import { env, loadEnv } from '../src/config/env.js';
import { httpLogger } from '../src/config/logger.js';
import { errorHandler } from '../src/middlewares/errorHandler.js';
import { defaultJsonBody, jsonBody } from '../src/middlewares/jsonBody.js';
import { buildHelmetMiddleware, createGlobalRateLimiter } from '../src/middlewares/security.js';
import { validateBody, validateParams, validateQuery } from '../src/middlewares/validate.js';
import { getCloudinaryCloudName } from '../src/utils/posterUrl.js';

describe('@cinema/api base app', () => {
  const app = createApp();

  it('GET /health returns 200 ok with x-request-id and helmet headers', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('@cinema/api');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('configures CSP image origins and upgrade-insecure-requests by environment', async () => {
    const originalNodeEnv = env.NODE_ENV;
    const originalAllowedOrigins = env.allowedOrigins;

    try {
      env.NODE_ENV = 'development';
      env.allowedOrigins = ['http://localhost:5173'];

      const devApp = express();
      devApp.use(buildHelmetMiddleware());
      devApp.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));

      const devRes = await request(devApp).get('/health');
      const devCsp = devRes.headers['content-security-policy'];
      expect(devCsp).toContain("img-src 'self' data: https: http://localhost:5173");
      expect(devCsp).not.toContain('upgrade-insecure-requests');

      env.NODE_ENV = 'production';
      const prodApp = express();
      prodApp.use(buildHelmetMiddleware());
      prodApp.get('/health', (_req, res) => res.status(200).json({ status: 'ok' }));

      const prodRes = await request(prodApp).get('/health');
      const prodCsp = prodRes.headers['content-security-policy'];
      expect(prodCsp).toContain("img-src 'self' data: https: http://localhost:5173");
      expect(prodCsp).toContain('upgrade-insecure-requests');
    } finally {
      env.NODE_ENV = originalNodeEnv;
      env.allowedOrigins = originalAllowedOrigins;
    }
  });

  it('GET /openapi.json returns valid OpenAPI 3.1 document', async () => {
    const res = await request(app).get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/health']).toBeDefined();

    // Booking security schemes & standardized error response schemas (#22)
    expect(res.body.paths['/api/v1/bookings'].post.security).toEqual([
      { bearerAuth: [] },
      { guestToken: [] },
    ]);
    for (const [pathKey, method] of [
      ['/api/v1/bookings/lookup', 'post'],
      ['/api/v1/bookings/{id}/payment-sessions', 'post'],
      ['/api/v1/bookings/{id}/cancel', 'post'],
    ]) {
      expect(res.body.paths[pathKey][method].security).toEqual([{ bearerAuth: [] }, {}]);
    }
    for (const [pathKey, method] of [
      ['/api/v1/bookings', 'post'],
      ['/api/v1/bookings/lookup', 'post'],
      ['/api/v1/bookings/me', 'get'],
      ['/api/v1/bookings/{id}', 'get'],
      ['/api/v1/bookings/{id}/payment-sessions', 'post'],
      ['/api/v1/bookings/{id}/cancel', 'post'],
    ]) {
      const responses = res.body.paths[pathKey][method].responses;
      for (const code of ['400', '429', '500']) {
        expect(responses[code], `${method.toUpperCase()} ${pathKey} missing ${code}`).toBeDefined();
        expect(
          responses[code].content?.['application/json']?.schema?.properties?.error,
          `${method.toUpperCase()} ${pathKey} ${code} missing apiErrorResponse schema`,
        ).toBeDefined();
      }
    }
  });

  it('GET /share/movies/:slug escapes HTML to prevent XSS', async () => {
    const shareApp = createApp({
      catalogModel: {
        async findMovieBySlug(slug) {
          return {
            id: 'movie-1',
            slug,
            title: '<script>alert(1)</script>',
            description: 'A & B <img src=x>',
            durationMinutes: 100,
            director: null,
            ageRating: 'T13',
            posterUrl: '/images/movies/demo.svg',
          };
        },
      },
      showtimeModel: {
        async listShareShowtimes() {
          return [
            {
              startsAt: '2026-12-20T12:00:00Z',
              format: '2D',
              cinemaName: 'Rạp <1>',
              screenName: 'Screen 1',
            },
          ];
        },
      },
    });
    const res = await request(shareApp).get('/share/movies/phim-demo');
    expect(res.text).toContain('20/12/2026 19:00');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(res.text).toContain('property="og:image"');
    expect(res.text).toContain('http://localhost:5173/images/movies/demo.svg');
    expect(res.headers['content-security-policy']).toMatch(
      /img-src [^;]*http:\/\/localhost:5173(?: |;|$)/,
    );
    expect(res.text).toContain('Rạp &lt;1&gt;');
  });

  it('allows only local poster paths and the configured Cloudinary cloud', () => {
    expect(
      resolveSharePosterUrl('/images/movies/demo.svg', {
        clientOrigin: 'https://cinevn.example',
        cloudinaryCloudName: 'cinevn-demo',
      }),
    ).toBe('https://cinevn.example/images/movies/demo.svg');
    expect(
      resolveSharePosterUrl(
        'https://res.cloudinary.com/cinevn-demo/image/upload/posters/demo.jpg',
        {
          cloudinaryCloudName: 'cinevn-demo',
        },
      ),
    ).toBe('https://res.cloudinary.com/cinevn-demo/image/upload/posters/demo.jpg');
    expect(
      resolveSharePosterUrl('https://res.cloudinary.com/other-cloud/image/upload/demo.jpg', {
        cloudinaryCloudName: 'cinevn-demo',
      }),
    ).toBeNull();
    expect(
      resolveSharePosterUrl('https://evil.example/images/demo.jpg', {
        cloudinaryCloudName: 'cinevn-demo',
      }),
    ).toBeNull();
  });

  it('uses the fixed Cloudinary cloud and a clean share URL when optional env values are empty', async () => {
    const cloudinaryCloudName = getCloudinaryCloudName('');
    expect(cloudinaryCloudName).toBe(POSTER_CLOUD_NAME);

    const shareApp = express();
    shareApp.get(
      '/share/movies/:slug',
      createShareController({
        catalogModel: {
          async findMovieBySlug(slug) {
            return {
              id: 'movie-1',
              slug,
              title: 'Phim demo',
              description: null,
              durationMinutes: 100,
              director: null,
              ageRating: 'T13',
              posterUrl: `https://res.cloudinary.com/${POSTER_CLOUD_NAME}/image/upload/posters/demo.jpg`,
            };
          },
        },
        showtimeModel: {
          async listShareShowtimes() {
            return [];
          },
        },
        clientOrigin: '',
        publicApiUrl: 'https://api.cinevn.example',
        cloudinaryCloudName,
      }).showMovieShare,
    );

    const res = await request(shareApp).get('/share/movies/phim-demo?utm_source=test');
    expect(res.status).toBe(200);
    expect(res.text).toContain(
      `<meta property="og:image" content="https://res.cloudinary.com/${POSTER_CLOUD_NAME}/image/upload/posters/demo.jpg" />`,
    );
    expect(res.text).toContain(
      '<meta property="og:url" content="https://api.cinevn.example/share/movies/phim-demo" />',
    );
    expect(res.text).not.toContain('utm_source=test');
  });

  it('validates share slugs and returns 404 when the movie does not exist', async () => {
    const shareApp = createApp({
      catalogModel: {
        async findMovieBySlug() {
          return null;
        },
      },
      showtimeModel: {
        async listShareShowtimes() {
          return [];
        },
      },
    });

    const missingMovie = await request(shareApp).get('/share/movies/unknown-movie');
    expect(missingMovie.status).toBe(404);
    expect(missingMovie.text).toContain('Không tìm thấy phim');

    const invalidSlug = await request(shareApp).get('/share/movies/not_valid');
    expect(invalidSlug.status).toBe(400);
    expect(invalidSlug.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/auth/refresh rejects unknown Origin or Referer with 403 and requestId', async () => {
    const resOrigin = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil-site.example');
    expect(resOrigin.status).toBe(403);
    expect(['CORS_FORBIDDEN', 'FORBIDDEN_ORIGIN']).toContain(resOrigin.body.error.code);
    expect(resOrigin.body.error.requestId).toBeTruthy();

    const resReferer = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Referer', 'https://evil-site.example/attack.html');
    expect(resReferer.status).toBe(403);
    expect(resReferer.body.error.code).toBe('FORBIDDEN_ORIGIN');
    expect(resReferer.body.error.requestId).toBeTruthy();
  });

  it('returns 404 JSON without stack trace on unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.stack).toBeUndefined();
  });

  it('enforces real secrets & DB URL in production while keeping dev/test defaults', () => {
    const devEnv = loadEnv({ NODE_ENV: 'development' });
    expect(devEnv.JWT_ACCESS_SECRET).toContain('dev_jwt_access_secret');
    expect(devEnv.COOKIE_SECURE).toBe(false);
    expect(loadEnv({ NODE_ENV: 'development', COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);

    const { privateKey } = generateKeyPairSync('ed25519');
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const otherPem = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    });

    const baseProdEnv = {
      NODE_ENV: 'production',
      CORE_DATABASE_URL: 'postgresql://prod_core:strong_pw@db:5432/cinema_core',
      JWT_ACCESS_SECRET: 'prod_jwt_access_secret_at_least_32_bytes_long_98765',
      PAYMENT_API_KEY: 'prod_payment_api_key_at_least_32_chars_long_98765',
      PAYMENT_WEBHOOK_SECRET: 'prod_webhook_hmac_secret_at_least_32_chars_long_98765',
      SERVICE_TOKEN_PRIVATE_KEY_PEM: privatePem,
    };

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();
      expect(() =>
        loadEnv({
          ...baseProdEnv,
          CORE_DATABASE_URL: 'postgresql://core_user:core_dev_pass@localhost:5432/cinema_core',
        }),
      ).toThrow(/Insecure production environment/);
      expect(() =>
        loadEnv({
          ...baseProdEnv,
          CORE_DATABASE_URL:
            'postgresql://prod_user:core_dev_pass@db.prod.internal:5432/cinema_core',
        }),
      ).toThrow(/Insecure production environment/);
      expect(() =>
        loadEnv({
          ...baseProdEnv,
          CORE_DATABASE_URL:
            'postgresql://prod_user:%63ore_dev_pass@db.prod.internal:5432/cinema_core',
        }),
      ).toThrow(/Insecure production environment/);
      expect(() =>
        loadEnv({
          ...baseProdEnv,
          SERVICE_TOKEN_PRIVATE_KEY_PEM: '',
        }),
      ).toThrow(/Environment validation failed/);
      expect(() =>
        loadEnv({
          ...baseProdEnv,
          SERVICE_TOKEN_PRIVATE_KEY_PEM: otherPem,
        }),
      ).toThrow(/Environment validation failed/);
      expect(() =>
        loadEnv({
          NODE_ENV: 'test',
          COOKIE_SECURE: 'invalid',
        }),
      ).toThrow(/Environment validation failed/);
    } finally {
      errSpy.mockRestore();
    }

    const prodEnv = loadEnv(baseProdEnv);
    expect(prodEnv.NODE_ENV).toBe('production');
    expect(prodEnv.COOKIE_SECURE).toBe(true);
    expect(loadEnv({ ...baseProdEnv, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });

  it('returns 429 RATE_LIMITED with Retry-After and requestId when requests exceed global rate limit', async () => {
    const testApp = express();
    testApp.use(httpLogger);
    testApp.use(
      createGlobalRateLimiter({
        max: 2,
        windowMs: 60_000,
      }),
    );

    testApp.get('/health', (_req, res) => {
      res.status(200).json({ status: 'ok' });
    });
    testApp.use(errorHandler);

    const first = await request(testApp).get('/health');
    const second = await request(testApp).get('/health');
    const third = await request(testApp).get('/health');

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);

    expect(third.status).toBe(429);
    expect(third.headers['retry-after']).toBeTruthy();
    expect(third.body.error.code).toBe('RATE_LIMITED');
    expect(third.body.error.requestId).toBeTruthy();
  });

  it('returns 400 MALFORMED_JSON on invalid JSON syntax (never 500)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken"');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('returns 422 VALIDATION_ERROR with flat fieldErrors for validateBody and 400 for params/query', async () => {
    const testApp = express();
    testApp.use(httpLogger);
    testApp.use(defaultJsonBody());

    const nestedBodySchema = z.object({
      guest: z.object({
        email: z.string().email('Email không hợp lệ'),
      }),
      combos: z.array(
        z.object({
          quantity: z.number().int().min(1, 'Số lượng tối thiểu 1'),
        }),
      ),
    });

    testApp.post(
      '/test-validate/:id',
      validateParams(z.object({ id: z.string().uuid() })),
      validateQuery(z.object({ page: z.coerce.number().int().min(1) })),
      validateBody(nestedBodySchema),
      (_req, res) => {
        res.json({ ok: true });
      },
    );
    testApp.use(errorHandler);

    const badParams = await request(testApp)
      .post('/test-validate/not-uuid?page=1')
      .send({ guest: { email: 'a@b.com' }, combos: [] });
    expect(badParams.status).toBe(400);
    expect(badParams.body.error.code).toBe('VALIDATION_ERROR');

    const badQuery = await request(testApp)
      .post('/test-validate/0fc36fee-1956-4a16-b33d-f6fc0a150eb5?page=0')
      .send({ guest: { email: 'a@b.com' }, combos: [] });
    expect(badQuery.status).toBe(400);

    const badBody = await request(testApp)
      .post('/test-validate/0fc36fee-1956-4a16-b33d-f6fc0a150eb5?page=1')
      .send({ guest: { email: 'bad' }, combos: [{ quantity: 0 }] });
    expect(badBody.status).toBe(422);
    expect(badBody.body.error.code).toBe('VALIDATION_ERROR');
    expect(badBody.body.error.details.fieldErrors['guest.email']).toEqual(['Email không hợp lệ']);
    expect(badBody.body.error.details.fieldErrors['combos.0.quantity']).toEqual([
      'Số lượng tối thiểu 1',
    ]);
  });

  it('configures CORS allowedHeaders and exposedHeaders for Idempotency-Key and X-Guest-Token', async () => {
    const preflight = await request(app)
      .options('/api/v1/guest-sessions')
      .set('Origin', env.allowedOrigins[0])
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Content-Type, Idempotency-Key, X-Guest-Token');

    expect(preflight.status).toBe(204);
    const allowed = String(preflight.headers['access-control-allow-headers'] || '').toLowerCase();
    expect(allowed).toContain('idempotency-key');
    expect(allowed).toContain('x-guest-token');
    const exposed = String(preflight.headers['access-control-expose-headers'] || '').toLowerCase();
    expect(exposed).toContain('location');
    expect(exposed).toContain('retry-after');
    expect(exposed).toContain('x-request-id');
  });

  it('enforces 100kb default json limit while allowing 512kb on poster upload route', async () => {
    const testApp = express();
    testApp.use(defaultJsonBody());
    testApp.post('/api/v1/normal', (req, res) => res.json({ size: req.body.data.length }));
    testApp.put('/api/v1/movies/123/poster', jsonBody('512kb'), (req, res) =>
      res.json({ size: req.body.data.length }),
    );
    testApp.use(errorHandler);

    const largePayload = { data: 'a'.repeat(180 * 1024) };

    const normalRes = await request(testApp).post('/api/v1/normal').send(largePayload);
    expect(normalRes.status).toBe(413);
    expect(normalRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    const posterRes = await request(testApp).put('/api/v1/movies/123/poster').send(largePayload);
    expect(posterRes.status).toBe(200);

    // Webhook route (with or without trailing slash) must skip defaultJsonBody so express.raw can verify HMAC
    const webhookApp = express();
    webhookApp.use(defaultJsonBody());
    webhookApp.post(
      '/api/v1/webhooks/payment',
      express.raw({ type: 'application/json' }),
      (req, res) => res.json({ isBuffer: Buffer.isBuffer(req.body) }),
    );
    const wh1 = await request(webhookApp)
      .post('/api/v1/webhooks/payment')
      .set('Content-Type', 'application/json')
      .send('{"ok":true}');
    const wh2 = await request(webhookApp)
      .post('/api/v1/webhooks/payment/')
      .set('Content-Type', 'application/json')
      .send('{"ok":true}');
    expect(wh1.body.isBuffer).toBe(true);
    expect(wh2.body.isBuffer).toBe(true);
  });

  it('configures Express trust proxy from environment', () => {
    expect(app.get('trust proxy')).toBe(env.TRUST_PROXY);
  });

  it('parses TRUST_PROXY environment values correctly', () => {
    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true);

    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);

    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);

    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'loopback' }).TRUST_PROXY).toBe('loopback');

    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'loopback, 10.0.0.0/8' }).TRUST_PROXY).toBe(
      'loopback, 10.0.0.0/8',
    );

    expect(loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '::1' }).TRUST_PROXY).toBe('::1');

    expect(loadEnv({ NODE_ENV: 'test' }).TRUST_PROXY).toBe(false);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '-1' })).toThrow();
      expect(() => loadEnv({ NODE_ENV: 'test', TRUST_PROXY: 'invalid-proxy' })).toThrow();
      expect(() => loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '10.0.0.1/99' })).toThrow();
      expect(() => loadEnv({ NODE_ENV: 'test', TRUST_PROXY: '999.999.999.999' })).toThrow();
    } finally {
      errSpy.mockRestore();
    }
  });
});

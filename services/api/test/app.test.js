import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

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

  it('GET /openapi.json returns valid OpenAPI 3.1 document', async () => {
    const res = await request(app).get('/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.paths['/health']).toBeDefined();
  });

  it('GET /share/movies/:slug escapes HTML to prevent XSS', async () => {
    const res = await request(app).get('/share/movies/%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain('<script>alert(1)</script>');
    expect(res.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('POST /api/v1/auth/refresh rejects unknown Origin or Referer with 403', async () => {
    const resOrigin = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Origin', 'https://evil-site.example');
    expect(resOrigin.status).toBe(403);
    expect(['CORS_FORBIDDEN', 'FORBIDDEN_ORIGIN']).toContain(resOrigin.body.error.code);

    const resReferer = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Referer', 'https://evil-site.example/attack.html');
    expect(resReferer.status).toBe(403);
    expect(resReferer.body.error.code).toBe('FORBIDDEN_ORIGIN');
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

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          CORE_DATABASE_URL: 'postgresql://core_user:core_dev_pass@localhost:5432/cinema_core',
          JWT_ACCESS_SECRET: 'prod_jwt_access_secret_at_least_32_bytes_long_98765',
          PAYMENT_API_KEY: 'prod_payment_api_key_at_least_32_chars_long_98765',
          PAYMENT_WEBHOOK_SECRET: 'prod_webhook_hmac_secret_at_least_32_chars_long_98765',
        }),
      ).toThrow(/Insecure production environment/);
    } finally {
      errSpy.mockRestore();
    }

    const prodEnv = loadEnv({
      NODE_ENV: 'production',
      CORE_DATABASE_URL: 'postgresql://prod_core:strong_pw@db:5432/cinema_core',
      JWT_ACCESS_SECRET: 'prod_jwt_access_secret_at_least_32_bytes_long_98765',
      PAYMENT_API_KEY: 'prod_payment_api_key_at_least_32_chars_long_98765',
      PAYMENT_WEBHOOK_SECRET: 'prod_webhook_hmac_secret_at_least_32_chars_long_98765',
    });
    expect(prodEnv.NODE_ENV).toBe('production');
  });
});
